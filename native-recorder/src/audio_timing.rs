use std::collections::VecDeque;

pub(super) struct Chunk {
    pub start: u64,
    pub samples: Vec<i16>,
}

// Positions count frames, never individual interleaved samples. WASAPI may
// wake once for several packets. The earliest projected start in a short
// lookahead filters late wakeups without delaying the real-time callback.
const fn position(cursor: u64, packets: &[(u64, u64)], tolerance: u64) -> u64 {
    let mut estimate = packets[0].0;
    let mut offset = packets[0].1;
    let mut i = 1;
    while i < packets.len() {
        let projected = packets[i].0.saturating_sub(offset);
        if projected < estimate {
            estimate = projected;
        }
        offset += packets[i].1;
        i += 1;
    }
    if cursor == 0 || estimate > cursor.saturating_add(tolerance) {
        estimate
    } else if cursor > estimate.saturating_add(tolerance) {
        // Slew sustained device drift by at most one frame per packet.
        cursor - 1
    } else {
        cursor
    }
}

pub(super) fn aligned(
    input: impl IntoIterator<Item = Chunk>,
    rate: u32,
    channels: u16,
) -> impl Iterator<Item = Chunk> {
    let mut source = input.into_iter().fuse();
    let mut queue = VecDeque::with_capacity(4);
    let mut cursor = 0;
    let frames = move |chunk: &Chunk| chunk.samples.len() as u64 / u64::from(channels);
    std::iter::from_fn(move || {
        queue.extend(source.by_ref().take(4 - queue.len()));
        let mut packets = [(0, 0); 4];
        for (slot, next) in packets.iter_mut().zip(&queue) {
            *slot = (next.start, frames(next));
        }
        let mut chunk = queue.pop_front()?;
        chunk.start = position(cursor, &packets[..queue.len() + 1], u64::from(rate) / 25);
        cursor = cursor.max(chunk.start + frames(&chunk));
        Some(chunk)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paired_callbacks_keep_every_frame() {
        for (rate, channels) in [(48000, 2), (44100, 1)] {
            let n = u64::from(rate) / 100;
            let input = (0..101).map(|i| Chunk {
                start: (i | 1) * n,
                samples: vec![i as i16; (n * u64::from(channels)) as usize],
            });
            let mut count = 0;
            for chunk in aligned(input, rate, channels) {
                assert_eq!(chunk.start, count * n);
                assert!(chunk.samples.iter().all(|&v| v == count as i16));
                count += 1;
            }
            assert_eq!(count, 101);
        }
    }

    #[test]
    fn preserve_initial_silence_and_real_gap_and_drain_tail() {
        let input = [48000, 48480, 96480, 96480, 97440, 97440].map(|start| Chunk {
            start,
            samples: vec![1; 960],
        });
        let starts: Vec<_> = aligned(input, 48000, 2).map(|c| c.start).collect();
        assert_eq!(starts, [48000, 48480, 96000, 96480, 96960, 97440]);
        assert_eq!(aligned([], 48000, 2).count(), 0);
    }
}
#[cfg(test)]
const _: () = {
    let mut n = 441u64;
    while n <= 480 {
        let mut i = 0;
        let mut cursor = 0;
        while i < 1000 {
            let t = (i | 1) * n;
            let next = ((i + 1) | 1) * n;
            let start = position(
                cursor,
                &[(t, n), (next, n), (t + 2 * n, n), (next + 2 * n, n)],
                4 * n,
            );
            assert!(start == i * n);
            cursor = start + n;
            i += 1;
        }
        assert!(
            position(
                cursor,
                &[(cursor + 101 * n, n), (cursor + 101 * n, n)],
                4 * n
            ) == cursor + 100 * n
        );
        assert!(position(cursor, &[(cursor + 6 * n, n), (cursor + n, n)], 4 * n) == cursor);
        assert!(position(cursor, &[(cursor - 6 * n, n)], 4 * n) == cursor - 1);
        n += 39;
    }
};
