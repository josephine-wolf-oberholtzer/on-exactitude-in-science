# Force simulation benchmark

Compares d3-force and its drop-in replacements on the graphs the app will draw,
set up the way the archive's `ForceGraph` set them up, but in 2D:

- a node per vertex, with a radius of `sqrt(child_count + 1)`;
- a **rudder** node per vertex, linked to it, with no gravity. It drifts to the side
  of the vertex away from its neighbors, and the direction to it says which way the
  vertex's label faces;
- a **control** node per edge, linked to both ends, which becomes the control point
  of the edge's Bézier curve. An `Alias Of` edge has none and is a plain link;
- many-body strengths of -3 (vertices), -1 (rudders) and -0.5 (control nodes),
  distances 1 to 250; link distances of the ends' radii added together; gravity of
  0.1 (none on rudders); centering; an alpha decay of 0.01 and a velocity decay of 0.5.

## Run

```sh
node bench/run.ts                              # the default scenarios, every candidate
node bench/run.ts --scenarios x2 --candidates wasm --repeats 1 --ticks 200
node bench/run.ts --scenarios all
```

Node runs the TypeScript directly. Results are printed, and written to
`bench/out/results.json`, which git ignores.

Each run is a full cooldown: 688 ticks takes alpha from 1 to 0.001. One run is
thrown away as a warm-up, then `--repeats` (3) are measured. The event loop gets
a turn between ticks, outside the timing, as it would between animation frames.
A threaded library needs that to start its workers, and without it the numbers
for `d3-force-wasm`'s threads are really single-threaded ones.

## Candidates

- `d3-force`, the baseline
- `d3-force-3d` in 2D mode, which the archive used
- a naive O(n²) many-body force, like the archive's own, as a control
- `d3-force-reuse`, which rebuilds the quadtree only every few ticks
- `d3-force-wasm` in exact and fast modes, on one thread and on threads

`d3-force-webgpu` needs a browser with WebGPU and is not run here.

## Quality

A faster layout that is worse is no gain, so each run's final layout of the vertices
is scored:

- **stress**: how far the layout's distances stray from hop counts in the graph,
  after the best uniform scaling. Lower is better.
- **edgeCV**: the variation of edge lengths over their mean.
- **overlaps**: pairs of vertices closer than their radii together.

## Fixtures

`fixtures/` holds real `/locality/` responses, captured from the live backend on
2026-12-19: random entities from `/random/`, kept when the locality was large.
Real responses stop at 500 vertices (and 700 to 1,500 edges), so the `x2` and `x4`
scenarios are disjoint copies of the largest few, to see how each library scales.
They are not what a real page looks like.
