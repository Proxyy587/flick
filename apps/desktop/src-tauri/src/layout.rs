//! Pure window-placement maths (tested without a display).

/// A monitor rectangle in logical points: x, y, width, height.
pub type Rect = (f64, f64, f64, f64);

/// Top-left for a `w` x `h` window centred on (`cx`, `cy`), clamped fully inside `m`.
/// A window larger than the monitor is pinned to the monitor's top-left.
pub fn centred_on(cx: f64, cy: f64, w: f64, h: f64, m: Rect) -> (f64, f64) {
    let (mx, my, mw, mh) = m;
    let x = (cx - w / 2.0).min(mx + mw - w).max(mx);
    let y = (cy - h / 2.0).min(my + mh - h).max(my);
    (x, y)
}

/// Convert a physical-pixel point and monitor (position, size, scale) to logical points.
pub fn to_logical(px: f64, py: f64, scale: f64) -> (f64, f64) { (px / scale, py / scale) }

/// The monitor whose physical rectangle contains the physical point, else the nearest one by centre distance.
/// Each monitor: (x, y, w, h) in physical pixels.
pub fn pick_monitor(px: f64, py: f64, mons: &[(f64, f64, f64, f64)]) -> Option<usize> {
    if let Some(i) = mons.iter().position(|&(x, y, w, h)| px >= x && px < x + w && py >= y && py < y + h) { return Some(i); }
    mons.iter().enumerate().min_by(|a, b| {
        let d = |m: &(f64, f64, f64, f64)| ((m.0 + m.2 / 2.0 - px).powi(2) + (m.1 + m.3 / 2.0 - py).powi(2)).sqrt();
        d(a.1).partial_cmp(&d(b.1)).unwrap()
    }).map(|(i, _)| i)
}

#[cfg(test)]
mod tests {
    use super::*;
    const M: Rect = (0.0, 0.0, 1440.0, 900.0);
    #[test] fn centres_when_there_is_room() { assert_eq!(centred_on(700.0, 400.0, 460.0, 460.0, M), (470.0, 170.0)); }
    #[test] fn clamps_to_every_edge() {
        assert_eq!(centred_on(5.0, 5.0, 460.0, 460.0, M), (0.0, 0.0));
        assert_eq!(centred_on(1439.0, 899.0, 460.0, 460.0, M), (980.0, 440.0));
    }
    #[test] fn works_on_a_monitor_left_of_and_above_the_origin() {
        let m: Rect = (-1920.0, -200.0, 1920.0, 1080.0);
        assert_eq!(centred_on(-1915.0, -195.0, 460.0, 460.0, m), (-1920.0, -200.0));
        assert_eq!(centred_on(-10.0, 870.0, 460.0, 460.0, m), (-460.0, 420.0));
    }
    #[test] fn oversized_window_is_pinned_top_left() { assert_eq!(centred_on(100.0, 100.0, 2000.0, 1000.0, M), (0.0, 0.0)); }
    #[test] fn hidpi_conversion() { assert_eq!(to_logical(2880.0, 1800.0, 2.0), (1440.0, 900.0)); }
    #[test] fn picks_monitor_under_cursor_across_mixed_dpi() {
        // 1x external on the left (1920x1080 at -1920), 2x laptop on the right (2880x1800 physical at 0)
        let mons = [(-1920.0, 0.0, 1920.0, 1080.0), (0.0, 0.0, 2880.0, 1800.0)];
        assert_eq!(pick_monitor(-5.0, 10.0, &mons), Some(0)); assert_eq!(pick_monitor(0.0, 10.0, &mons), Some(1));
        assert_eq!(pick_monitor(5000.0, 10.0, &mons), Some(1)); // outside every monitor: nearest
        assert_eq!(pick_monitor(1.0, 1.0, &[]), None);
    }
}
