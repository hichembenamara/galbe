const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "galbe-cintrage-"));
function exportScene(name) {
  const request = path.join(root, "examples", name + ".json");
  const output = path.join(tmp, name + ".glb");
  const report = JSON.parse(execFileSync(process.execPath, [
    path.join(root, "dist/galbe-agent.cjs"), "--requete", request, "--sortie", output
  ]));
  assert.equal(report.ok, true);
  const bytes = fs.readFileSync(output);
  assert.equal(bytes.toString("ascii", 0, 4), "glTF");
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.equal(bytes.toString("ascii", 16, 20), "JSON");
  const end = 20 + bytes.readUInt32LE(12);
  assert.equal(bytes.readUInt32LE(end + 4), 0x004e4942);
  const gltf = JSON.parse(bytes.toString("utf8", 20, end));
  function vec3(id) {
    const a = gltf.accessors[id], v = gltf.bufferViews[a.bufferView];
    assert.equal(a.componentType, 5126);
    assert.equal(a.type, "VEC3");
    const start = end + 8 + (v.byteOffset || 0) + (a.byteOffset || 0);
    return Array.from({ length: a.count }, (_, i) => [0, 4, 8].map(
      k => bytes.readFloatLE(start + i * (v.byteStride || 12) + k)
    ));
  }
  return { gltf, vec3, report };
}

const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
function near(a, b, tol) {
  assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b} (±${tol})`);
}

function soufflet() {
  const { gltf, vec3, report } = exportScene("Soufflet");
  // Plan du coude en coordonnées glTF, longueurs en millimètres.
  const p = [[-21,-18], [-21,2.98682], [-3.98682,20], [17,20]];
  const tangent = t => p[0].map((_, i) => 3 * (
    (1-t)**2 * (p[1][i]-p[0][i]) + 2*t*(1-t)*(p[2][i]-p[1][i]) + t*t*(p[3][i]-p[2][i])
  ));
  // Quadrature de Simpson sur la vitesse, indépendante des cordes du moteur.
  function arc(t) {
    const step = t / 256;
    let sum = 0;
    for (let i = 0; i <= 256; i++)
      sum += (i === 0 || i === 256 ? 1 : i % 2 ? 4 : 2) * Math.hypot(...tangent(i*step));
    return sum * step / 3;
  }
  const length = arc(1), bend = report.etapes.find(s => s.action === "cintrer");
  near(bend.longueurMm, length, 0.001);
  const membrane = gltf.nodes.find(n => n.name === "Membrane · méridienne");
  assert.deepEqual(membrane.translation, [0,0,0]);
  assert.deepEqual(membrane.rotation, [0,0,0,1]);
  assert.deepEqual(membrane.scale, [1,1,1]);
  const attrs = gltf.meshes[membrane.mesh].primitives[0].attributes;
  const vertices = vec3(attrs.POSITION).map(v => v.map(x => x * 1000));
  const colors = vec3(attrs.COLOR_0);
  assert.equal(colors.length, vertices.length);
  assert.equal(new Set(colors.map(c => c.join(","))).size, 8);
  const linear = rgb => rgb.map(x => ((x/255 + 0.055)/1.055)**2.4);
  let worst = 0;
  for (const [z, radius, rgb] of [[-30,8], [-25.7,11,[48,155,164]], [1,8.3], [30,8]]) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 32; i++) {
      const t = (lo + hi)/2;
      if (arc(t) < length*(z+30)/60) lo = t; else hi = t;
    }
    const t = (lo + hi)/2, u = 1-t;
    const center = p[0].map((_,i) => u**3*p[0][i]+3*t*u*u*p[1][i]+3*t*t*u*p[2][i]+t**3*p[3][i]);
    const [dx,dy] = tangent(t), speed = Math.hypot(dx,dy);
    for (let j = 0; j < 48; j++) {
      const angle = j*Math.PI/24, r = radius*Math.cos(angle);
      const target = [center[0]+r*dy/speed, center[1]-r*dx/speed, radius*Math.sin(angle)];
      let best = Infinity, at = -1;
      vertices.forEach((v,i) => { const d = dist(v,target); if (d < best) { best = d; at = i; } });
      near(best,0,0.012);
      worst = Math.max(worst,best);
      if (rgb) near(dist(colors[at], linear(rgb)),0,1e-6);
    }
  }
  assert.ok(colors.some(c => dist(c,linear([14,35,46])) < 1e-6));
  console.log(`Soufflet : arc ${length.toFixed(7)} mm, agent ${bend.longueurMm.toFixed(7)} mm, écart maximal sur 192 points ${worst.toFixed(6)} mm, 8 couleurs.`);
}

function rivetage() {
  const { gltf } = exportScene("Rivetage");
  const carter = gltf.nodes.find(n => n.name === "Carter · épaulement");
  assert.deepEqual(carter.translation, [0,0,0]);
  assert.deepEqual(carter.scale, [1,1,1]);
  assert.deepEqual(carter.rotation, [0,0,0,1]);
  const rivets = gltf.nodes.filter(n => /^Rivet \d+$/.test(n.name));
  assert.equal(rivets.length,18);
  assert.deepEqual(new Set(carter.children), new Set(rivets.map(n => gltf.nodes.indexOf(n))));
  assert.ok(gltf.meshes[rivets[0].mesh]);
  const centers = rivets.map(n => {
    assert.equal(n.mesh,rivets[0].mesh);
    assert.deepEqual(n.scale, [1,1,1]);
    const [x,y,z] = n.translation.map(v => v*1000);
    near(y,0,1e-7);
    assert.ok(Math.hypot(x,z) > 20.6 && Math.hypot(x,z) < 23.4);
    return [x,y,z];
  });
  const first = rivets.findIndex(n => n.name === "Rivet 1");
  near(dist(centers[first],[12.07969245,0,-18.35038813]),0,1e-6);
  const min = Math.min(...centers.flatMap((p,i) => centers.slice(0,i).map(q => dist(p,q))));
  near(min,5.27580039,1e-5);
  assert.ok(min >= 5.15);
  console.log(`Rivetage : 18 rivets enfants du carter, un maillage partagé, entraxe minimal ${min.toFixed(7)} mm sur 153 paires.`);
}
try { soufflet(); rivetage(); }
finally { fs.rmSync(tmp, { recursive: true, force: true }); }
