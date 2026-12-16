use crate::domain::{Call, Result};
use base64::{engine::general_purpose::STANDARD, Engine};
use hound::{SampleFormat, WavSpec, WavWriter};
use serde_json::Value;
use std::{fs::File, io::BufWriter, path::Path};

type Track = WavWriter<BufWriter<File>>;
pub struct Capture([Track; 2]);
impl Capture {
    pub fn open(dir: &Path, id: &str) -> Result<Self> {
        let spec = WavSpec {
            channels: 1,
            sample_rate: 24000,
            bits_per_sample: 16,
            sample_format: SampleFormat::Int,
        };
        std::fs::create_dir_all(dir).map_err(|_| "Cannot create recording directory.")?;
        let track = |role: &str| {
            WavWriter::create(dir.join(format!("{id}-{role}.wav")), spec)
                .map_err(|_| "Cannot create recording.")
        };
        Ok(Self([track("assistant")?, track("remote")?]))
    }
    pub fn close(self) -> bool {
        self.0
            .into_iter()
            .map(|t| t.finalize().is_ok())
            .collect::<Vec<_>>()
            .iter()
            .all(|v| *v)
    }
}
pub fn reflect(call: &mut Call, event: &Value, channel: usize, capture: &mut Option<Capture>) {
    if channel == 0 {
        if let Some(end) = event["end_ms"].as_u64() {
            if end <= call.audio_end {
                return;
            }
            call.audio_end = end;
        }
    }
    let Some(data) = event[if channel == 0 { "delta" } else { "audio" }].as_str() else {
        return;
    };
    let Ok(raw) = STANDARD.decode(data) else {
        return;
    };
    if raw.len() < 2 || raw.len() % 2 != 0 {
        return;
    }
    let mut power = 0.;
    for pair in raw.chunks_exact(2) {
        let value = i16::from_le_bytes([pair[0], pair[1]]);
        power += (value as f64 / 32768.).powi(2);
        if let Some(writer) = capture {
            if writer.0[channel].write_sample(value).is_err() {
                *capture = None;
                call.view.capturing = false;
                call.view.notice = "Recording interrupted. Check disk space.".into();
            }
        }
    }
    let rms = (power / (raw.len() / 2) as f64).sqrt();
    if call.view.row.phase == crate::domain::Phase::Connected {
        call.listener
            .audio(call.view.row.elapsed, channel, rms > 0.005, &raw);
    }
    call.level(
        channel,
        ((20. * rms.log10() + 60.) * 2.).clamp(0., 100.) as u8,
    );
}
