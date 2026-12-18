//! Conservative single-tone detector for the reflected 24 kHz remote track.
//! This yields a candidate only. The call must *also* have a mailbox prompt.
//! Work one 20 ms frame at a time, including across sideband packet boundaries.
const FRAME: usize = 480;
#[derive(Default)]
pub(crate) struct Tone {
    samples: Vec<f32>,
    frequency: f32,
    frames: u32,
    quiet: u8,
}

impl Tone {
    pub(super) fn low_frequency(&self) -> bool {
        self.frequency < 650.
    }

    pub(crate) fn sample(&mut self, sample: i16) -> bool {
        self.samples.push(sample as f32);
        if self.samples.len() != FRAME {
            return false;
        }
        let energy = self.samples.iter().map(|s| s * s).sum::<f32>();
        let frequency = single_tone(&self.samples, energy);
        self.samples.clear();
        if let Some(f) = frequency {
            if (f - self.frequency).abs() > 25. {
                self.frames = 0;
            }
            self.frequency = f;
            self.frames = self.frames.saturating_add(1);
            self.quiet = 0;
        } else if self.frames > 0 {
            // The first frame may straddle the end of the tone. Speech
            // or music continuing across the tail isn't a recording cue.
            if self.quiet > 0 && energy > FRAME as f32 * 164.0_f32.powi(2) {
                self.quiet = 0;
                self.frames = 0;
                return false;
            }
            self.quiet += 1;
            // Require the end of the tone. Ignore clicks, long signals and
            // short dropouts in a continuous tone.
            if self.quiet >= 4 {
                // Some business mailboxes use a short, pure 440 Hz beep.
                // Don't admit a sustained dial tone, busy tone or ringback.
                let max_frames = if self.low_frequency() { 18 } else { 75 };
                let accepted = (6..=max_frames).contains(&self.frames);
                self.frames = 0;
                self.quiet = 0;
                return accepted;
            }
        }
        false
    }
}

fn single_tone(x: &[f32], energy: f32) -> Option<f32> {
    if energy < FRAME as f32 * 150.0_f32.powi(2) {
        return None;
    }
    // Estimate the fundamental from positive crossings, then measure the
    // fraction of energy in that sinusoid. Two-frequency DTMF, ringing,
    // speech and broadband noise generally fail the frequency or purity test.
    let mut first = 0.;
    let mut last = 0.;
    let mut count = 0;
    for (i, p) in x.windows(2).enumerate() {
        if p[0] <= 0. && p[1] > 0. {
            last = i as f32 - p[0] / (p[1] - p[0]);
            if count == 0 {
                first = last;
            }
            count += 1;
        }
    }
    if count < 2 {
        return None;
    }
    let hz = 24000. * (count - 1) as f32 / (last - first);
    if !(650.0..=1850.0).contains(&hz) && !(435.0..=445.0).contains(&hz) {
        return None;
    }
    let coeff = 2. * (std::f32::consts::TAU * hz / 24000.).cos();
    let (mut a, mut b) = (0., 0.);
    for sample in x {
        (a, b) = (sample + coeff * a - b, a);
    }
    let ratio = 2. * (a * a + b * b - coeff * a * b) / (FRAME as f32 * energy);
    (ratio > 0.84).then_some(hz)
}
