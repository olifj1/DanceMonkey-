// Built-in poses for checking the rig before real moves exist:
// a standing pose, the T-pose and a looping test dance on the beat.
// The Move editor will replace the test dance with authored clips.
(function () {
  const DM = (window.DM = window.DM || {});
  const { q } = DM.Math;
  const e = q.euler;

  function stand() {
    return {
      root: [0, 0, 0],
      rot: {
        'upperArm.L': e(0, 0, -1.25),
        'upperArm.R': e(0, 0, 1.25),
        'lowerArm.L': e(0, 0.15, 0),
        'lowerArm.R': e(0, -0.15, 0),
      },
    };
  }

  function tpose() {
    return { root: [0, 0, 0], rot: {} };
  }

  const smooth = (x) => x * x * (3 - 2 * x);

  // beat: how many beats since the start (time * bpm / 60).
  function testDance(beat) {
    const bounce = Math.pow(Math.abs(Math.sin(Math.PI * beat)), 1.5); // knees bend on every beat
    const sway = Math.sin((Math.PI * beat) / 2); // side to side over two beats
    const raiseL = smooth(0.5 + 0.5 * Math.sin((Math.PI * beat) / 2));
    const raiseR = smooth(0.5 - 0.5 * Math.sin((Math.PI * beat) / 2));
    const knee = 0.5 * bounce;
    // Drop the hips by exactly what the bent legs lose, so the feet stay on the floor.
    const drop = 0.58 * (1 - Math.cos(knee / 2));
    return {
      root: [0.04 * sway, -drop, 0],
      rot: {
        hips: e(0, 0.22 * sway, 0.05 * sway),
        spine: e(0.04 * bounce, -0.1 * sway, -0.04 * sway),
        chest: e(0, -0.08 * sway, -0.03 * sway),
        head: e(0.1 * bounce - 0.05, 0.12 * sway, 0.1 * sway),
        'upperArm.L': e(0, 0.2, -1.2 + 2.3 * raiseL),
        'lowerArm.L': e(0, 0.3, 0.9 * raiseL),
        'hand.L': e(0, 0, 0.3 * Math.sin(Math.PI * beat * 2) * raiseL),
        'upperArm.R': e(0, -0.2, 1.2 - 2.3 * raiseR),
        'lowerArm.R': e(0, -0.3, -0.9 * raiseR),
        'hand.R': e(0, 0, -0.3 * Math.sin(Math.PI * beat * 2) * raiseR),
        'upperLeg.L': e(-knee * 0.5, 0, -0.04),
        'lowerLeg.L': e(knee, 0, 0),
        'foot.L': e(-knee * 0.5, 0, 0),
        'upperLeg.R': e(-knee * 0.5, 0, 0.04),
        'lowerLeg.R': e(knee, 0, 0),
        'foot.R': e(-knee * 0.5, 0, 0),
      },
    };
  }

  DM.TestPoses = { stand, tpose, testDance };
})();
