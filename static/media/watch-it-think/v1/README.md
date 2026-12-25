# Watch it think: delivery assets

Atlas Systems-owned copies of the media and weights behind `/lab/watch-it-think/`.

- `mnist-mlp.f32`: the trained weights of the atlas-model-lab Stage 4 digit network, as one float32 block. The page loads it with a same-origin request and runs the network in the browser.
- `nn-learns-720p.mp4` and `nn-learns-poster.jpg`: the NNLearns film, re-encoded to 720p for phones, and a poster frame.
- `provenance.json`: source repositories, pull requests, commits, hashes and measured results.

Both sources are now merged on main (atlas-model-lab pull requests 16 and 17, atlas-motion pull request 39), but neither is a tagged release, so nothing here is a release. Rollback is removing this directory and the `lab/watch-it-think/` route together.

The MNIST dataset is not stored here, only the learned weights.
