use crate::domain::*;
use crate::setup::Preferences;
use rusqlite::{params, Connection, OptionalExtension};
pub struct Db(Connection);
const ERR: &str = "Local database unavailable. Check disk space and file permissions.";
fn parse<T: serde::de::DeserializeOwned>(s: &str) -> Result<T> {
    serde_json::from_str(s).map_err(|_| "Invalid data in local storage.".into())
}
impl Db {
    pub fn open(conn: Connection) -> Result<Self> {
        conn.execute_batch("PRAGMA secure_delete=ON; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS prefs(id INTEGER PRIMARY KEY, value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY, started INTEGER NOT NULL, metadata TEXT NOT NULL, transcript TEXT);
 CREATE INDEX IF NOT EXISTS recent ON calls(started DESC);").map_err(|_|ERR)?;
        let db = Self(conn);
        for mut r in db.history()? {
            if r.phase.busy() {
                r.phase = if r.live {
                    Phase::Uncertain
                } else {
                    Phase::Failed
                };
                r.reason =
                    "Interrupted. Verify call status with the carrier before continuing.".into();
                db.put(&r)?;
            }
        }
        Ok(db)
    }
    pub fn config(&self) -> Result<Settings> {
        let s: Option<String> = self
            .0
            .query_row("SELECT value FROM prefs WHERE id=1", [], |r| r.get(0))
            .optional()
            .map_err(|_| ERR)?;
        s.map_or_else(
            || Ok(Settings::default()),
            |v| parse::<Settings>(&v)?.validate(),
        )
    }
    pub fn configure(&self, c: &Settings) -> Result<()> {
        self.0
            .execute(
                "INSERT OR REPLACE INTO prefs VALUES (1,?)",
                [serde_json::to_string(c).map_err(|_| ERR)?],
            )
            .map_err(|_| ERR)?;
        Ok(())
    }
    // The progress row is independent from the caller, allowlist and limits.
    pub fn setup(&self) -> Result<Preferences> {
        let stored: Option<String> = self
            .0
            .query_row("SELECT value FROM prefs WHERE id=2", [], |r| r.get(0))
            .optional()
            .map_err(|_| ERR)?;
        let prefs: Preferences = stored
            .as_deref()
            .map(parse)
            .transpose()?
            .unwrap_or_default();
        prefs.validate()?;
        Ok(prefs)
    }
    pub fn save_setup(&self, prefs: &Preferences) -> Result<()> {
        prefs.validate()?;
        self.0
            .execute(
                "INSERT OR REPLACE INTO prefs (id,value) VALUES (2,?)",
                [serde_json::to_string(prefs).map_err(|_| ERR)?],
            )
            .map_err(|_| ERR)?;
        Ok(())
    }
    pub fn put(&self, r: &Record) -> Result<()> {
        let started = i64::try_from(r.started).map_err(|_| ERR)?;
        let metadata = serde_json::to_string(r).map_err(|_| ERR)?;
        self.0
            .execute(
                "INSERT INTO calls(id,started,metadata) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET metadata=excluded.metadata",
                params![r.id, started, metadata],
            )
            .map_err(|_| ERR)?;
        Ok(())
    }
    pub fn history(&self) -> Result<Vec<Record>> {
        let mut stmt = self
            .0
            .prepare("SELECT metadata FROM calls ORDER BY started DESC")
            .map_err(|_| ERR)?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|_| ERR)?;
        rows.map(|v| parse(&v.map_err(|_| ERR)?)).collect()
    }
    pub fn save(&self, v: &Snapshot) -> Result<()> {
        let mut row = v.row.clone();
        row.saved = true;
        if self
            .0
            .execute(
                "UPDATE calls SET transcript=?,metadata=? WHERE id=?",
                params![
                    serde_json::to_string(&v.lines).map_err(|_| ERR)?,
                    serde_json::to_string(&row).map_err(|_| ERR)?,
                    row.id
                ],
            )
            .map_err(|_| ERR)?
            != 1
        {
            return Err("Record missing.".into());
        }
        Ok(())
    }
    pub fn transcript(&self, id: &str) -> Result<Vec<Line>> {
        let s: String = self
            .0
            .query_row("SELECT transcript FROM calls WHERE id=?", [id], |r| {
                r.get(0)
            })
            .map_err(|_| "No approved transcript for this call.")?;
        parse(&s)
    }
    pub fn delete(&self, id: &str) -> Result<()> {
        self.0
            .execute("DELETE FROM calls WHERE id=?", [id])
            .map_err(|_| ERR)?;
        Ok(())
    }
}
