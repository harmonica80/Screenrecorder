//! Blend only the small overlay rectangles into the captured BGRA frame.
use serde::Deserialize;

#[derive(Deserialize)]
pub struct Texture {
    pub w: usize,
    pub h: usize,
    pub hex: String,
}
#[derive(Deserialize)]
pub struct Mark {
    pub texture: Texture,
    pub position: String,
    pub mx: f64,
    pub my: f64,
    pub width: f64,
    pub clock: bool,
}
#[derive(Deserialize)]
pub struct Camera {
    pub device: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub aspect: f64,
    pub shape: String,
    pub decoration: Option<Texture>,
}

#[derive(Clone, Copy)]
pub struct Rect {
    pub x: usize,
    pub y: usize,
    pub w: usize,
    pub h: usize,
}
impl Rect {
    fn fit(sw: usize, sh: usize, w: f64, aspect: f64) -> Self {
        let w = w.min(sw as f64).min(sh as f64 * aspect).round().max(1.) as usize;
        let h = (w as f64 / aspect).round().clamp(1., sh as f64) as usize;
        Self { x: 0, y: 0, w, h }
    }
}
impl Camera {
    pub fn rect(&self, sw: usize, sh: usize) -> Rect {
        let mut r = Rect::fit(sw, sh, self.width * sw as f64, self.aspect.clamp(0.2, 5.));
        r.w = (r.w & !1).max(2);
        r.h = (r.h & !1).max(2);
        r.x = ((self.x * sw as f64).round() as usize).min(sw - r.w);
        r.y = ((self.y * sh as f64).round() as usize).min(sh - r.h);
        r
    }
}
pub struct Sprite {
    pub rect: Rect,
    rgba: Vec<u8>,
}
impl Texture {
    fn decode(self) -> Result<Vec<u8>, String> {
        if !(1..=4096).contains(&self.w)
            || !(1..=2048).contains(&self.h)
            || self.w * self.h > 2097152
            || self.hex.len() != self.w * self.h * 8
            || !self.hex.is_ascii()
        {
            return Err("圖層尺寸無效".into());
        }
        (0..self.hex.len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&self.hex[i..i + 2], 16).map_err(|_| "圖層格式無效".into()))
            .collect()
    }
    pub fn sprite(self, r: Rect) -> Result<Sprite, String> {
        let (w, h) = (self.w, self.h);
        let rgba = self.decode()?;
        Ok(Sprite::scale(r, &rgba, w, h))
    }
}
impl Sprite {
    fn scale(rect: Rect, src: &[u8], w: usize, h: usize) -> Self {
        let mut rgba = vec![0; rect.w * rect.h * 4];
        for y in 0..rect.h {
            for x in 0..rect.w {
                let i = 4 * (y * h / rect.h * w + x * w / rect.w);
                let d = 4 * (y * rect.w + x);
                rgba[d..d + 4].copy_from_slice(&src[i..i + 4]);
            }
        }
        Self { rect, rgba }
    }
    pub fn paint(&self, out: &mut [u8], stride: usize) {
        let r = self.rect;
        for y in 0..r.h {
            let d = ((y + r.y) * stride + r.x) * 4;
            for (dst, src) in out[d..d + 4 * r.w]
                .chunks_exact_mut(4)
                .zip(self.rgba[y * r.w * 4..].chunks_exact(4))
            {
                let a = src[3] as u32;
                if a == 0 {
                    continue;
                }
                for c in 0..3 {
                    dst[c] =
                        ((src[2 - c] as u32 * a + dst[c] as u32 * (255 - a) + 127) / 255) as u8;
                }
            }
        }
    }
}
pub struct Watermark {
    sprite: Sprite,
    atlas: Option<(Vec<u8>, usize, usize)>,
    last: String,
}
impl Mark {
    pub fn prepare(self, sw: usize, sh: usize) -> Result<Watermark, String> {
        let (w, h) = (self.texture.w, self.texture.h);
        let pixels = self.texture.decode()?;
        let mut r = Rect::fit(sw, sh, self.width * sw as f64, w as f64 / h as f64);
        let mx = (self.mx * sw as f64) as usize;
        let my = (self.my * sh as f64) as usize;
        let align = |space: usize, margin: usize, low: &str, high: &str| {
            if self.position.contains(low) {
                margin.min(space)
            } else if self.position.contains(high) {
                space.saturating_sub(margin)
            } else {
                space / 2
            }
        };
        r.x = align(sw - r.w, mx, "left", "right");
        r.y = align(sh - r.h, my, "top", "bottom");
        let sprite = Sprite::scale(r, &pixels, w, h);
        if self.clock && w % 19 != 0 {
            return Err("時間字型圖層錯誤".into());
        }
        Ok(Watermark {
            sprite,
            atlas: self.clock.then_some((pixels, w, h)),
            last: String::new(),
        })
    }
}
#[cfg(windows)]
fn local_time() -> String {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetLocalTime(time: *mut [u16; 8]);
    }
    let mut time = [0u16; 8];
    // SYSTEMTIME is eight consecutive WORDs. GetLocalTime writes all eight.
    unsafe {
        GetLocalTime(&mut time);
    }
    let [year, month, _, day, hour, min, sec, _] = time;
    format!("{year:04}-{month:02}-{day:02} {hour:02}:{min:02}:{sec:02}")
}
#[cfg(not(windows))]
fn local_time() -> String {
    "2026-01-01 00:00:00".into()
}
impl Watermark {
    pub fn paint(&mut self, out: &mut [u8], stride: usize) {
        if let Some((atlas, w, h)) = &self.atlas {
            let stamp = local_time();
            if stamp != self.last {
                let mut pixels = vec![0; atlas.len()];
                let cell = *w / 19 * 4;
                for (i, c) in stamp.bytes().enumerate() {
                    let glyph = b"0123456789-: ".iter().position(|b| *b == c).unwrap_or(12);
                    for y in 0..*h {
                        let from = y * w * 4 + glyph * cell;
                        let to = y * w * 4 + i * cell;
                        pixels[to..to + cell].copy_from_slice(&atlas[from..from + cell]);
                    }
                }
                self.sprite = Sprite::scale(self.sprite.rect, &pixels, *w, *h);
                self.last = stamp;
            }
        }
        self.sprite.paint(out, stride);
    }
}
pub fn paint_camera(out: &mut [u8], stride: usize, src: &[u8], r: Rect, shape: &str) {
    let radius = match shape {
        "circle" => r.h.min(r.w) / 2,
        "rounded" => 18.min(r.h.min(r.w) / 2),
        _ => 0,
    };
    for y in 0..r.h {
        let dy = radius.saturating_sub(y.min(r.h - 1 - y));
        let inset = radius - ((radius * radius - dy * dy) as f64).sqrt() as usize;
        let start = (y * r.w + inset) * 4;
        let dst = ((y + r.y) * stride + r.x + inset) * 4;
        let len = (r.w - 2 * inset) * 4;
        out[dst..dst + len].copy_from_slice(&src[start..start + len]);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn transparent_and_red() {
        let t = Texture {
            w: 2,
            h: 1,
            hex: "ff000080ffffff00".into(),
        };
        let mut out = [0; 16];
        t.sprite(Rect {
            x: 1,
            y: 0,
            w: 2,
            h: 1,
        })
        .unwrap()
        .paint(&mut out, 4);
        assert_eq!(out[6], 128);
        out[6] = 0;
        assert_eq!(out, [0; 16]);
    }
    #[test]
    fn circle_and_bounds() {
        let mut out = [0; 144];
        paint_camera(
            &mut out,
            6,
            &[1; 64],
            Rect {
                x: 1,
                y: 1,
                w: 4,
                h: 4,
            },
            "circle",
        );
        assert_eq!(out[28], 0);
        assert_eq!(out[84], 1);
        assert_eq!(out[140], 0);
    }
    #[test]
    fn rejects_bad_texture() {
        assert!(
            Texture {
                w: 2,
                h: 1,
                hex: "00".into()
            }
            .decode()
            .is_err()
        );
    }
}
