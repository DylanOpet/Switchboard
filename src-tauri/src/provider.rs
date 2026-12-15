//! Telnyx credential-based termination. Keep the credential destination pinned.
use crate::{
    domain::{id, Result},
    setup::Check,
    vault,
};
use tokio::{
    io::{
        AsyncBufRead, AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt,
        BufReader,
    },
    net::TcpStream,
};
use tokio_native_tls::{native_tls, TlsConnector};
pub const HOSTS: [&str; 1] = ["sip.telnyx.com"];
pub fn endpoint(host: &str) -> Result<String> {
    if !HOSTS.contains(&host) {
        return Err("Select a supported Telnyx endpoint.".into());
    }
    Ok(format!("sips:{host}:5061"))
}

// RFC 3261 §10.2.3: no Contact and no Expires. Query bindings without registering a new address.
fn query(host: &str, user: &str, call: &str, tag: &str, seq: u8, authorization: &str) -> String {
    format!("REGISTER sip:{host} SIP/2.0\r\nVia: SIP/2.0/TLS switchboard.invalid;branch=z9hG4bK{};rport\r\nMax-Forwards: 70\r\nFrom: <sip:{user}@{host}>;tag={tag}\r\nTo: <sip:{user}@{host}>\r\nCall-ID: {call}@switchboard.invalid\r\nCSeq: {seq} REGISTER\r\n{authorization}Content-Length: 0\r\n\r\n",id())
}
pub async fn probe(host: &str) -> Result<Check> {
    endpoint(host)?;
    let user = vault::read("sip-user")?;
    let pass = vault::read("sip-password")?;
    let tls = TlsConnector::from(native_tls::TlsConnector::new().map_err(|_| "TLS unavailable.")?);
    let Ok(conn) = TcpStream::connect((host, 5061)).await else {
        return Ok(Check::inconclusive(
            "Cannot reach Telnyx. Check your connection and TCP port 5061.",
        ));
    };
    let mut stream = tls
        .connect(host, conn)
        .await
        .map_err(|_| "Telnyx TLS verification failed.")?;
    Ok(exchange(&mut stream, host, &user, &pass).await.unwrap_or_else(|| Check::inconclusive(
        "TLS connected, but Telnyx could not confirm Digest authentication. Check your trunk in the portal.",
    )))
}

// TCP reads are not SIP message boundaries. Keep unread bytes across replies
// and bound all provisional messages, headers and bodies for each REGISTER.
const MAX_REPLY_BYTES: u64 = 32 * 1024;
const MAX_PROVISIONAL: usize = 16;

async fn final_reply(stream: &mut (impl AsyncBufRead + Unpin), seq: u8) -> Option<(u16, String)> {
    let mut input = stream.take(MAX_REPLY_BYTES);
    for _ in 0..=MAX_PROVISIONAL {
        let mut bytes = Vec::new();
        loop {
            let len = input.read_until(b'\n', &mut bytes).await.ok()?;
            if len < 2 || !bytes.ends_with(b"\r\n") {
                return None;
            }
            if len == 2 {
                break;
            }
        }
        let reply = String::from_utf8(bytes).ok()?;
        let mut lines = reply.lines();
        let status = lines
            .next()?
            .strip_prefix("SIP/2.0 ")?
            .split_whitespace()
            .next()?;
        let code = status.parse::<u16>().ok()?;
        if status.len() != 3 || !(100..700).contains(&code) {
            return None;
        }
        let mut length = None;
        for line in lines.filter(|s| !s.is_empty()) {
            let (name, value) = line.split_once(':')?;
            let name = name.trim();
            if name.eq_ignore_ascii_case("Content-Length") || name.eq_ignore_ascii_case("l") {
                let size = value.trim().parse::<u64>().ok()?;
                if length.replace(size).is_some() {
                    return None;
                }
            } else if name.eq_ignore_ascii_case("CSeq") {
                let mut parts = value.split_whitespace();
                if parts.next()?.parse::<u8>().ok()? != seq || parts.next()? != "REGISTER" {
                    return None;
                }
            }
        }
        // A provisional reply may carry a body. Never parse it as a status line.
        let size = length.unwrap_or(0);
        if size > input.limit() {
            return None;
        }
        if size != 0 {
            input.read_exact(&mut vec![0; size as usize]).await.ok()?;
        }
        if code >= 200 {
            return Some((code, reply));
        }
    }
    None
}

// A successful TCP/TLS connection or an unchallenged 200 cannot prove the
// supplied credentials. Only mark a challenged Digest exchange verified.
async fn exchange(
    stream: &mut (impl AsyncRead + AsyncWrite + Unpin),
    host: &str,
    user: &str,
    pass: &str,
) -> Option<Check> {
    let (call, tag) = (id(), id());
    let mut authorization = String::new();
    let mut stream = BufReader::new(stream);
    for seq in 1..=2 {
        let msg = query(host, user, &call, &tag, seq, &authorization);
        stream.write_all(msg.as_bytes()).await.ok()?;
        let (code, reply) = final_reply(&mut stream, seq).await?;
        if code == 200 && seq == 2 {
            return Some(Check::verified("Telnyx accepted Digest authentication over TLS. Verify outbound routing and SRTP separately."));
        }
        if code == 403 || seq == 2 && matches!(code, 401 | 407) {
            return Some(Check::failed("Telnyx denied authentication or registration queries. Check SIP credentials and connection policy.".into()));
        }
        // No second request has been sent yet. A pre-buffered success cannot
        // be evidence that this challenge was answered.
        if !stream.buffer().is_empty() {
            return None;
        }
        let (challenge, header) = match code {
            401 => ("WWW-Authenticate", "Authorization"),
            407 => ("Proxy-Authenticate", "Proxy-Authorization"),
            _ => return None,
        };
        let value = reply
            .lines()
            .filter_map(|v| v.split_once(':'))
            .find(|(k, _)| k.eq_ignore_ascii_case(challenge))?
            .1
            .trim();
        let mut digest = digest_auth::parse(value).ok()?;
        let mut ctx = digest_auth::AuthContext::new(user, pass, format!("sip:{host}"));
        ctx.method = "REGISTER".into();
        let response = digest.respond(&ctx).ok()?.to_string();
        if response.contains(['\r', '\n']) {
            return None;
        }
        authorization = format!("{header}: {response}\r\n");
    }
    None
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn binding_query_is_non_mutating() {
        let q = query(HOSTS[0], "user", "abc", "tag", 1, "");
        assert!(!q.contains("Contact:"));
        assert!(!q.contains("Expires:"));
        assert!(!q.contains("INVITE"));
        assert!(endpoint("sip.telnyx.com@other.invalid").is_err());
    }

    #[tokio::test]
    async fn fragmented_provisional_body_cannot_substitute_for_a_final_response() {
        let body = "SIP/2.0 200 OK\r\n\r\n";
        let data = format!(
            "SIP/2.0 100 Trying\r\nCSeq: 1 REGISTER\r\nl: {}\r\n\r\n{body}SIP/2.0 403 Forbidden\r\nContent-Length: 0\r\n\r\n",
            body.len()
        );
        let mut stream = BufReader::with_capacity(3, data.as_bytes());
        let (code, _) = final_reply(&mut stream, 1).await.unwrap();
        assert_eq!(code, 403);
    }

    #[tokio::test]
    async fn malformed_stale_or_excessive_replies_are_inconclusive() {
        let trying = "SIP/2.0 100 Trying\r\nContent-Length: 0\r\n\r\n";
        let ok = "SIP/2.0 200 OK\r\n\r\n";
        for data in [
            format!("{}{ok}", trying.repeat(MAX_PROVISIONAL + 1)),
            format!(
                "SIP/2.0 100 Trying\r\nX-Large: {}\r\n\r\n{ok}",
                "a".repeat(MAX_REPLY_BYTES as usize)
            ),
            format!("SIP/2.0 100 Trying\r\nContent-Length: 999999\r\n\r\n{ok}"),
            format!("SIP/2.0 100 Trying\r\nContent-Length: 0\r\nl: 2\r\n\r\n{ok}"),
            "SIP/2.0 200 OK\r\nCSeq: 1 REGISTER\r\n\r\n".into(),
            "SIP/2.0 200 OK\r\nContent-Length: 4\r\n\r\nab".into(),
            trying.into(),
        ] {
            let mut stream = BufReader::new(data.as_bytes());
            assert!(final_reply(&mut stream, 2).await.is_none());
        }
    }

    #[tokio::test]
    async fn digest_requires_a_challenge_and_never_dials_or_sends_plaintext_passwords() {
        use crate::setup::Status;
        let challenge = "SIP/2.0 401 Unauthorized\r\nWWW-Authenticate: Digest realm=\"sample\", nonce=\"fixture\", algorithm=MD5\r\n\r\n";
        let ok = "SIP/2.0 200 OK\r\n\r\n";
        let denied = "SIP/2.0 403 Forbidden\r\n\r\n";
        let trying = "SIP/2.0 100 Trying\r\nContent-Length: 0\r\n\r\n";
        let trying_challenge = format!("{trying}{challenge}");
        let trying_ok =
            format!("{trying}SIP/2.0 200 OK\r\nCSeq: 2 REGISTER\r\nContent-Length: 0\r\n\r\n");
        let premature_ok = format!("{challenge}{ok}");
        for (responses, expected) in [
            (vec![ok], None),
            (vec![trying_ok.as_str()], None),
            (vec![premature_ok.as_str()], None),
            (
                vec![trying_challenge.as_str(), trying_ok.as_str()],
                Some(Status::Verified),
            ),
            (vec![challenge, ok], Some(Status::Verified)),
            (vec![challenge, denied], Some(Status::Failed)),
            (vec![challenge, challenge], Some(Status::Failed)),
            (vec!["unexpected reply\r\n\r\n"], None),
        ] {
            let (mut client, mut server) = tokio::io::duplex(4096);
            let query = exchange(&mut client, HOSTS[0], "user", "fixture-password");
            let respond = async {
                for (i, reply) in responses.iter().enumerate() {
                    let mut buf = [0u8; 4096];
                    let len = server.read(&mut buf).await.unwrap();
                    let message = std::str::from_utf8(&buf[..len]).unwrap();
                    assert!(message.starts_with("REGISTER "));
                    assert_eq!(message.contains("Authorization: Digest"), i == 1);
                    for forbidden in ["INVITE", "Contact:", "Expires:", "fixture-password"] {
                        assert!(!message.contains(forbidden));
                    }
                    server.write_all(reply.as_bytes()).await.unwrap();
                }
            };
            let (result, ()) = tokio::time::timeout(std::time::Duration::from_secs(2), async {
                tokio::join!(query, respond)
            })
            .await
            .unwrap();
            assert_eq!(result.map(|check| check.status), expected);
        }
    }
}
