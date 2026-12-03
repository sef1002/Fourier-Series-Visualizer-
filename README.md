# Fourier Series Visualizer

An interactive tool that shows how periodic signals are built from sums of sinusoids. Pick a square, sawtooth or triangle wave, add Fourier terms one at a time, mute individual harmonics, and watch the time-domain waveform and its frequency spectrum change together. It also measures the approximation error and the Gibbs overshoot as you go.

Part of my electromagnetics and signals portfolio: [Electromagnetics Portfolio](https://sef1002.github.io/yousef-EM-portfolio/)

## Features

- **Three waveforms:** square, sawtooth and triangle, each with its exact sine-series coefficients.
- **Live time-domain plot:** the N-term approximation (cyan) against the ideal waveform (red, dashed), with the Gibbs peak marked.
- **Frequency spectrum:** amplitude of every harmonic on a fixed scale, so you can compare the $1/n$ decay of the square and sawtooth waves with the $1/n^2$ decay of the triangle. Faint dots show where the not-yet-added harmonics will land.
- **Mute harmonics:** click a harmonic chip or a spectrum bar to filter that frequency out.
- **Measured convergence:** RMS error against the ideal waveform, peak value, and Gibbs overshoot as a percentage of the jump (the limit is about 8.95%).
- **Playback and export:** animate N from 1 to 50 at an adjustable speed, and save the current view as a PNG.
- **Responsive and crisp:** canvases render at the device pixel ratio and resize with the layout.

## Mathematics

All three waveforms are odd functions, so every cosine coefficient vanishes and each is a pure sine series. Here $N$ is the number of non-zero terms.

Square wave of period $2\pi$:

$$
f_N(x) = \frac{4}{\pi} \sum_{k=0}^{N-1} \frac{1}{2k+1} \sin\big((2k+1)x\big)
$$

Sawtooth wave:

$$
f_N(x) = -\frac{2}{\pi} \sum_{n=1}^{N} \frac{1}{n} \sin(nx)
$$

Triangle wave:

$$
f_N(x) = \frac{8}{\pi^2} \sum_{k=0}^{N-1} \frac{(-1)^k}{(2k+1)^2} \sin\big((2k+1)x\big)
$$

Near a jump discontinuity of size $\Delta$, the partial sums overshoot by a fixed fraction of the jump, about $0.0895\,\Delta$, no matter how large $N$ becomes. That is the Gibbs phenomenon. For the square wave and the sawtooth ($\Delta = 2$) the peak approaches 1.179.

## Implementation notes

- Vanilla JavaScript and the HTML5 canvas. No plotting libraries and no build step. MathJax (from a CDN) typesets the equations on the page only.
- The series is sampled at 800 midpoints on $[-\pi, \pi]$. Midpoints never land exactly on a jump, so the RMS error is not biased by a single sample.
- Canvases are sized to `clientWidth × devicePixelRatio` and redrawn through a `ResizeObserver`, so they stay sharp on retina screens and on any layout width.
- Playback uses `requestAnimationFrame` with a terms-per-second rate, and pauses automatically when the tab is hidden.
- The exported PNG is composited onto a solid background with a title, so it is readable on both light and dark pages.

## Run it

It is a static site. Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Files

| File         | Purpose                                              |
| ------------ | ---------------------------------------------------- |
| `index.html` | Page structure, controls and written explanations    |
| `style.css`  | Layout and dark theme                                |
| `script.js`  | Waveform maths, rendering, interaction and export    |

## Connection to my learning

This project extends the numerical and visualization techniques I used in my electromagnetism portfolio. Sharp edges in time mean wide bandwidth in frequency, which is the same idea behind filtering, EMI, and channel limits in real hardware. Building it gave me a working intuition for signal decomposition that I will carry into signal processing, communications and circuits.
