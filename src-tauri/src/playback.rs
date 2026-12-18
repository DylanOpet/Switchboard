//! Local, read-only replay of a completed call. The webview can request a
//! call ID and a sample offset, never a file name or arbitrary file contents.
use crate::{
    domain::{Phase, Record, Result},
    engine::{lock, Shared},
    pickup::tone::Tone,
};
use serde::Serialize;
use std::{
    fs::File,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};
use tauri::State;

const RATE: u32 = 24_000;
const CHUNK: u32 = 4 * RATE;
const BARS: usize = 96;
const UNAVAILABLE: &str = "Recording unavailable.";

struct Track {
    file: File,
    start: u64,
    frames: u32,
}

impl Track {
    fn open(dir: &Path, id: &str, side: &str) -> Option<Self> {
        let path = dir.join(format!("{id}-{side}.wav"));
        if !path.symlink_metadata().ok()?.is_file() || path.canonicalize().ok()?.parent()? != dir {
            return None;
        }
        let file = File::open(path).ok()?;
        let reader = hound::WavReader::new(file).ok()?;
        let spec = reader.spec();
        let frames = reader.duration();
        // Switchboard writes bounded 24 kHz mono PCM16 tracks only.
        if spec.channels != 1
            || spec.sample_rate != RATE
            || spec.bits_per_sample != 16
            || spec.sample_format != hound::SampleFormat::Int
            || !(1..=RATE * 7500).contains(&frames)
        {
            return None;
        }
        let mut file = reader.into_inner();
        let start = file.stream_position().ok()?;
        if start + u64::from(frames) * 2 > file.metadata().ok()?.len() {
            return None;
        }
        Some(Self {
            file,
            start,
            frames,
        })
    }

    fn read(&mut self, offset: u32, count: u32) -> Result<Vec<u8>> {
        let count = self.frames.saturating_sub(offset).min(count);
        if count == 0 {
            return Ok(vec![]);
        }
        let mut bytes = vec![0; 2 * count as usize];
        self.file
            .seek(SeekFrom::Start(self.start + 2 * u64::from(offset)))
            .and_then(|_| self.file.read_exact(&mut bytes))
            .map_err(|_| UNAVAILABLE)?;
        Ok(bytes)
    }
}

struct Pair {
    sides: [Option<Track>; 2],
    frames: u32,
}

impl Pair {
    fn open(dir: &Path, row: &Record) -> Result<Self> {
        if !row.live
            || !row.recording
            || !matches!(row.phase, Phase::Ended | Phase::Failed)
            || !uuid::Uuid::parse_str(&row.id).is_ok_and(|id| id.to_string() == row.id)
            || !dir.symlink_metadata().is_ok_and(|m| m.is_dir())
        {
            return Err(UNAVAILABLE.into());
        }
        let dir = dir.canonicalize().map_err(|_| UNAVAILABLE)?;
        let sides = ["assistant", "remote"].map(|side| Track::open(&dir, &row.id, side));
        let frames = sides
            .iter()
            .flatten()
            .map(|s| s.frames)
            .max()
            .ok_or(UNAVAILABLE)?;
        Ok(Self { sides, frames })
    }

    // Return at most four seconds, interleaved. Keep the two original clocks
    // intact. Missing audio on the shorter side is silence, never time-stretched.
    fn chunk(&mut self, offset: u32) -> Result<Vec<u8>> {
        if offset >= self.frames {
            return Err("Outside the recording.".into());
        }
        let count = (self.frames - offset).min(CHUNK);
        let mut bytes = vec![0; 4 * count as usize];
        for (channel, side) in self.sides.iter_mut().enumerate() {
            if let Some(track) = side {
                let data = track.read(offset, count)?;
                for (sample, pair) in data.chunks_exact(2).zip(bytes.chunks_exact_mut(4)) {
                    pair[channel * 2..channel * 2 + 2].copy_from_slice(sample);
                }
            }
        }
        Ok(bytes)
    }

    fn info(&mut self, row: &Record) -> Result<Info> {
        let mut peaks = vec![[0; 2]; BARS];
        for (channel, side) in self.sides.iter_mut().enumerate() {
            if let Some(track) = side {
                // Bound the overview cost even for a two-hour call.
                for (i, peak) in peaks.iter_mut().enumerate() {
                    let at = |n: usize| (u64::from(self.frames) * n as u64 / BARS as u64) as u32;
                    let len = at(i + 1) - at(i);
                    let sample = len.min(RATE);
                    let bytes = track.read(at(i) + (len - sample) / 2, sample)?;
                    let max = pcm(&bytes).map(i16::unsigned_abs).max().unwrap_or(0);
                    peak[channel] = ((f32::from(max) / 32768.).sqrt() * 100.) as u8;
                }
            }
        }
        let speech = if row.pickup.mailbox() || row.voicemail_status.is_some() {
            self.mailbox_speech()?
        } else {
            None
        };
        let [assistant_frames, remote_frames] = self
            .sides
            .each_ref()
            .map(|s| s.as_ref().map_or(0, |t| t.frames));
        Ok(Info {
            assistant_frames,
            remote_frames,
            peaks,
            speech,
        })
    }

    // Old versions sometimes missed spontaneous speech because no application
    // instruction was sent. Check the two actual tracks close to the last cue.
    // This can identify overlapping speech, never receipt by the remote mailbox.
    fn mailbox_speech(&mut self) -> Result<Option<Speech>> {
        let [Some(assistant), Some(remote)] = &mut self.sides else {
            return Ok(None);
        };
        let from = remote.frames.saturating_sub(RATE * 120);
        let bytes = remote.read(from, RATE * 120)?;
        let mut tone = Tone::default();
        let mut last = None;
        for (i, sample) in pcm(&bytes).enumerate() {
            if tone.sample(sample) {
                // The tone detector consumes 80 ms of trailing quiet.
                last = Some((from + i as u32 + 1).saturating_sub(RATE * 80 / 1000));
            }
        }
        let Some(cue) = last else { return Ok(None) };
        let begin = cue.saturating_sub(2 * RATE);
        let output = assistant.read(begin, 12 * RATE)?;
        let mut first = None;
        let mut after = 0;
        for (i, frame) in output.chunks_exact(960).enumerate() {
            let pos = begin + i as u32 * 480;
            if pcm(frame).map(|s| i64::from(s).pow(2)).sum::<i64>() > 480 * 164 * 164 {
                first.get_or_insert(pos);
                if pos >= cue {
                    after += 1;
                }
            }
        }
        // Exclude clicks, keypad taps, brief acknowledgments and late replies.
        Ok(first
            .filter(|p| *p <= cue + 5 * RATE && after >= 65)
            .map(|start| Speech {
                start_ms: start / 24,
                tone_ms: cue / 24,
            }))
    }
}

fn pcm(bytes: &[u8]) -> impl Iterator<Item = i16> + '_ {
    bytes
        .chunks_exact(2)
        .map(|s| i16::from_le_bytes([s[0], s[1]]))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    assistant_frames: u32,
    remote_frames: u32,
    peaks: Vec<[u8; 2]>,
    speech: Option<Speech>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Speech {
    start_ms: u32,
    tone_ms: u32,
}

fn lookup(state: &Shared, id: &str) -> Result<(PathBuf, Record)> {
    let engine = lock(state);
    engine.available()?;
    let row = engine.db.record(id)?;
    if row.id != id {
        return Err(UNAVAILABLE.into());
    }
    Ok((engine.dir.clone(), row))
}

#[tauri::command]
pub async fn recording_info(state: State<'_, Shared>, id: String) -> Result<Info> {
    let (dir, row) = lookup(&state, &id)?;
    tokio::task::spawn_blocking(move || Pair::open(&dir, &row)?.info(&row))
        .await
        .map_err(|_| UNAVAILABLE)?
}

#[tauri::command]
pub async fn recording_chunk(
    state: State<'_, Shared>,
    id: String,
    offset: u32,
) -> Result<tauri::ipc::Response> {
    let (dir, row) = lookup(&state, &id)?;
    let bytes = tokio::task::spawn_blocking(move || Pair::open(&dir, &row)?.chunk(offset))
        .await
        .map_err(|_| UNAVAILABLE)??;
    Ok(tauri::ipc::Response::new(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        domain::id,
        pickup::Pickup,
        tests::{engine, new_call},
    };
    use std::{
        fs,
        sync::{Arc, Mutex},
    };

    struct Fixture(PathBuf);
    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn fixture() -> (Fixture, Record) {
        let root = std::env::temp_dir().join(id());
        fs::create_dir(&root).unwrap();
        let mut row = new_call().view.row;
        row.phase = Phase::Ended;
        row.recording = true;
        (Fixture(root), row)
    }
    fn write(dir: &Path, id: &str, side: &str, samples: impl Iterator<Item = i16>) {
        let spec = hound::WavSpec {
            channels: 1,
            sample_rate: RATE,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        };
        let mut file =
            hound::WavWriter::create(dir.join(format!("{id}-{side}.wav")), spec).unwrap();
        for value in samples {
            file.write_sample(value).unwrap()
        }
        file.finalize().unwrap();
    }
    #[test]
    fn bounded_seeks_keep_shorter_tracks_in_sync_without_a_saved_transcript() {
        let (dir, row) = fixture();
        assert!(!row.saved);
        write(
            &dir.0,
            &row.id,
            "assistant",
            (0..CHUNK + 1).map(|_| -325_i16),
        );
        write(&dir.0, &row.id, "remote", (0..CHUNK + 3).map(|_| 77_i16));
        let mut pair = Pair::open(&dir.0, &row).unwrap();
        let info = pair.info(&row).unwrap();
        assert_eq!(info.assistant_frames, CHUNK + 1);
        assert_eq!(info.remote_frames, CHUNK + 3);
        assert!(info.peaks.iter().all(|side| side[0] > side[1]));
        assert_eq!(pair.chunk(0).unwrap().len(), CHUNK as usize * 4);
        assert_eq!(
            pcm(&pair.chunk(CHUNK).unwrap()).collect::<Vec<_>>(),
            [-325, 77, 0, 77, 0, 77]
        );
        assert!(pair.chunk(u32::MAX).is_err());
        assert!(pair.chunk(CHUNK + 3).is_err());
        assert_eq!(pcm(&pair.chunk(1).unwrap()).next(), Some(-325));
    }
    #[test]
    fn missing_invalid_and_unapproved_tracks_are_never_returned() {
        let (dir, mut row) = fixture();
        assert!(Pair::open(&dir.0, &row).is_err());
        fs::write(dir.0.join(format!("{}-remote.wav", row.id)), b"invalid").unwrap();
        write(&dir.0, &row.id, "assistant", [0, 12].into_iter());
        let mut one = Pair::open(&dir.0, &row).unwrap();
        assert_eq!(one.info(&row).unwrap().remote_frames, 0);
        assert_eq!(
            pcm(&one.chunk(0).unwrap()).collect::<Vec<_>>(),
            [0, 0, 12, 0]
        );
        row.live = false;
        assert!(Pair::open(&dir.0, &row).is_err());
        row.live = true;
        row.recording = false;
        assert!(Pair::open(&dir.0, &row).is_err());
        row.recording = true;
        row.phase = Phase::Connected;
        assert!(Pair::open(&dir.0, &row).is_err());
        row.phase = Phase::Ended;
        let store = Arc::new(Mutex::new(engine()));
        assert!(lookup(&store, &row.id).is_err());
        lock(&store).db.put(&row).unwrap();
        assert!(lookup(&store, &row.id).is_ok());
        lock(&store).db.delete(&row.id).unwrap();
        assert!(lookup(&store, &row.id).is_err());
        row.id = "../outside".into();
        assert!(Pair::open(&dir.0, &row).is_err());
    }
    #[test]
    fn brief_filler_is_not_a_voicemail_and_speech_over_the_beep_is_recognized() {
        let (dir, mut row) = fixture();
        row.pickup = Pickup::MailboxMenu;
        write(
            &dir.0,
            &row.id,
            "remote",
            (0..RATE * 6).map(|i| {
                if (RATE * 3..RATE * 3 + 3600).contains(&i) {
                    ((i as f32 * 440. * std::f32::consts::TAU / 24000.).sin() * 16000.) as i16
                } else {
                    0
                }
            }),
        );
        for (duration, expected) in [(0, false), (400, false), (3000, true)] {
            write(
                &dir.0,
                &row.id,
                "assistant",
                (0..RATE * 6).map(|i| {
                    if (RATE * 2 + 12000..RATE * 2 + 12000 + duration * 24).contains(&i) {
                        650
                    } else {
                        0
                    }
                }),
            );
            let found = Pair::open(&dir.0, &row).unwrap().info(&row).unwrap().speech;
            assert_eq!(found.is_some(), expected);
            if let Some(s) = found {
                assert!(s.start_ms < s.tone_ms);
                assert!((3100..=3180).contains(&s.tone_ms));
            }
        }
    }

    #[test]
    #[ignore = "Local opt-in read-only inspection of a recorded historical mailbox call"]
    fn private_playback_replay() {
        let root = PathBuf::from(std::env::var_os("SWITCHBOARD_LOCAL_RECORDINGS").unwrap());
        let mut row = new_call().view.row;
        row.id = std::env::var("SWITCHBOARD_RECORDING_ID").unwrap();
        row.phase = Phase::Ended;
        row.pickup = Pickup::MailboxMenu;
        row.recording = true;
        let mut pair = Pair::open(&root, &row).unwrap();
        let info = pair.info(&row).unwrap();
        let speech = info
            .speech
            .expect("Expected local assistant speech after a mailbox cue");
        assert!(speech.start_ms < speech.tone_ms);
        eprintln!(
            "Tone ~{} ms, speech from ~{} ms, sides {} and {} ms",
            speech.tone_ms,
            speech.start_ms,
            info.assistant_frames / 24,
            info.remote_frames / 24
        );
        let mut files = ["assistant", "remote"].map(|side| {
            hound::WavReader::open(root.join(format!("{}-{side}.wav", row.id))).unwrap()
        });
        let mut checked = 0;
        while checked < pair.frames {
            let bytes = pair.chunk(checked).unwrap();
            for (i, sample) in pcm(&bytes).enumerate() {
                assert_eq!(
                    sample,
                    files[i % 2]
                        .samples::<i16>()
                        .next()
                        .transpose()
                        .unwrap()
                        .unwrap_or(0)
                );
            }
            checked += (bytes.len() / 4) as u32;
        }
        assert_eq!(checked, pair.frames);
        eprintln!("Verified {checked} stereo frames against both original tracks");
    }
}
