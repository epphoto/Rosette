// Original dimensions come from ffmpeg's description of the input, not the 1280 px preview.
import { test } from 'node:test'
import assert from 'node:assert/strict'

test('inputDimensions reads the original, not the scaled output', async () => {
  process.env.APP_MODE = 'local'
  const { inputDimensions } = await import('../server/processor.ts')
  const jpeg = "Input #0, image2, from 'input':\n  Duration: 00:00:00.04, start: 0.000000, bitrate: 4000 kb/s\n  Stream #0:0: Video: mjpeg (Baseline), yuvj420p(pc, bt470bg/unknown/unknown), 5464x8192 [SAR 300:300 DAR 683:1024], 25 fps\nStream mapping:\nOutput #0, image2, to 'poster.jpg':\n  Stream #0:0: Video: mjpeg, yuvj420p, 852x1280"
  assert.deepEqual(inputDimensions(jpeg), { width: 5464, height: 8192 })
  const phone = "Input #0, mov,mp4, from 'input':\n  Stream #0:0[0x1](und): Video: hevc (Main) (hvc1 / 0x31637668), yuv420p(tv), 3840x2160, 45000 kb/s, 29.97 fps (default)\n    Side data:\n      displaymatrix: rotation of -90.00 degrees\nOutput #0, mp4, to 'preview.mp4':\n  Stream #0:0: Video: h264, 720x1280"
  assert.deepEqual(inputDimensions(phone), { width: 2160, height: 3840 })
  assert.deepEqual(inputDimensions('nothing useful'), { width: 0, height: 0 })
})
