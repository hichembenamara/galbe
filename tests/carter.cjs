const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const agent = path.resolve(process.env.GALBE_AGENT || path.join(__dirname, '../dist/galbe-agent.cjs'));
const exemple = path.resolve(__dirname, '../examples/Carter.json');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'galbe-carter-'));
function cli(args, requete) {
  const reponse = JSON.parse(execFileSync(process.execPath, [agent, ...args], {
    cwd: tmp, encoding: 'utf8', input: JSON.stringify(requete)
  }));
  assert.equal(reponse.ok, true);
  return reponse;
}

// Intersection verticale par coordonnées barycentriques dans le plan XY.
function intersections({pos, faces}, x, y) {
  const hauteurs = [];
  for (let i = 0; i < faces.length; i += 3) {
    const [a, b, c] = Array.from(faces.slice(i, i + 3), j => pos.slice(3*j, 3*j+3));
    const dx = x-a[0], dy = y-a[1];
    const ux = b[0]-a[0], uy = b[1]-a[1], vx = c[0]-a[0], vy = c[1]-a[1];
    const det = ux*vy-uy*vx;
    if (Math.abs(det) < 1e-10) continue;
    const u = (dx*vy-dy*vx)/det, v = (ux*dy-uy*dx)/det;
    if (u >= -1e-9 && v >= -1e-9 && u+v <= 1+1e-9)
      hauteurs.push(a[2] + u*(b[2]-a[2]) + v*(c[2]-a[2]));
  }
  return hauteurs.sort((a,b) => a-b).filter((z,i,t) => i === 0 || z-t[i-1] > 1e-6);
}

try {
  cli(['--vide', '--requete', exemple, '--sortie', 'Carter.galbescene']);
  const scene = JSON.parse(fs.readFileSync(path.join(tmp, 'Carter.galbescene')));
  const objet = id => scene.objets.find(o => o.id === id);
  for (const id of [1,2,3]) assert.equal(objet(id).visible, false);
  assert.equal(objet(4).visible, true);
  assert.equal(objet(4).parent, 0);
  assert.deepEqual(objet(4).rgb, objet(1).rgb);
  const mesure = cli(['Carter.galbescene'], {action:'mesurer', objet:4, ferme:true}).objets[0];
  assert.equal(mesure.euler, 0);
  const theorique = 48*36*18 - 42*30*12 - 2*3*Math.PI*6**2;
  const volume = mesure.volumeSigneMm3;
  assert.ok(Math.abs(volume-theorique) < theorique*0.03, 'Volume mesuré ' + volume);
  assert.deepEqual(intersections(objet(4).base, 0.21, 0.37), []);
  const z = intersections(objet(4).base, 11, 0.37);
  assert.equal(z.length, 4);
  const epaisseurs = [z[1]-z[0], z[3]-z[2]];
  for (const e of epaisseurs) assert.ok(Math.abs(e-3) < 0.3, 'Paroi mesurée ' + e);
  cli(['Carter.galbescene','--sortie','Carter.glb']);
  const glb = fs.readFileSync(path.join(tmp,'Carter.glb'));
  const fin = 20 + glb.readUInt32LE(12);
  const g = JSON.parse(glb.toString('utf8',20,fin));
  assert.deepEqual(g.nodes.map(n => n.name), [4,5,6].map(id => objet(id).nom));
  const primitive = g.meshes[g.nodes[0].mesh].primitives[0];
  const lire = (id, type, n) => {
    const a = g.accessors[id], b = g.bufferViews[a.bufferView];
    assert.equal(a.componentType,type === Float32Array ? 5126 : 5123);
    return new type(glb.buffer,glb.byteOffset + fin + 8 + (b.byteOffset||0) + (a.byteOffset||0),n*a.count);
  };
  const points = lire(primitive.attributes.POSITION,Float32Array,3);
  const base = {pos:[],faces:lire(primitive.indices,Uint16Array,1)};
  assert.equal(base.faces.length,mesure.triangles*3);
  // Le GLB est en mètres et son axe vertical est Y.
  for(let i=0;i<points.length;i+=3)base.pos.push(points[i]*1000,-points[i+2]*1000,points[i+1]*1000);
  assert.deepEqual(intersections(base,0.21,0.37),[]);
  const relu = intersections(base,11,0.37);
  assert.equal(relu.length,4);
  assert(relu.every((v,i)=>Math.abs(v-z[i])<1e-5));
  console.log('Carter fermé, Euler 0. Volume ' + volume.toFixed(1) + ' / ' + theorique.toFixed(1)
    + ' mm³ (tolérance de grille 3 %). Parois ' + epaisseurs.map(e=>e.toFixed(2)).join(' et ')
    + ' mm (±0,3 mm).');
} finally {
  fs.rmSync(tmp, {recursive:true, force:true});
}
