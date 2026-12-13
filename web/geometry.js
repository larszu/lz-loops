export const square = () => [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
export function layout(count, cols, mirror = false) {
  const rows = Math.ceil(count / cols);
  return Array.from({ length: count }, (_, i) =>
    mirror
      ? { x: 0, y: 0, w: 1, h: 1 }
      : { x: (i % cols) / cols, y: Math.floor(i / cols) / rows, w: 1 / cols, h: 1 / rows },
  );
}
export function convex(points) {
  return points.every(([x, y], i) => {
    const [a, b] = points[(i + 1) % 4],
      [c, d] = points[(i + 2) % 4];
    return (a - x) * (d - b) - (b - y) * (c - a) > 0.003;
  });
}
// Homografie für eine Ebene von W × H Pixeln, Ursprung oben links.
export function matrix(points, W, H) {
  const [[x, y], [a, b], [c, d], [e, f]] = points;
  const dx = a - c,
    dy = b - d,
    ex = e - c,
    ey = f - d,
    s = x - a + c - e,
    t = y - b + d - f;
  const det = dx * ey - ex * dy;
  const g = (s * ey - ex * t) / det,
    h = (dx * t - s * dy) / det;
  return [
    a - x + g * a,
    ((b - y + g * b) * H) / W,
    0,
    g / W,
    ((e - x + h * e) * W) / H,
    f - y + h * f,
    0,
    h / H,
    0,
    0,
    1,
    0,
    x * W,
    y * H,
    0,
    1,
  ];
}
