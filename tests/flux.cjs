const assert=require('node:assert/strict'),path=require('node:path'),{spawn}=require('node:child_process');
const outil=process.env.GALBE_AGENT||path.resolve(__dirname,'../dist/galbe-agent.cjs');
const scene=path.resolve(__dirname,'../examples/Aster.galbescene');
const delai=5000;
function attendre(p){return new Promise((ok,ko)=>{const t=setTimeout(()=>ko(Error('Délai de réponse dépassé.')),delai);p.then(v=>{clearTimeout(t);ok(v)},e=>{clearTimeout(t);ko(e)})})}
async function ecrire(stream,donnees){if(!stream.write(donnees))await attendre(new Promise(ok=>stream.once('drain',ok)))}
async function run(){
  const enfant=spawn(process.execPath,[outil,'--session',scene],{stdio:['pipe','pipe','pipe']});
  let sortie='',erreur='',fin;const lignes=[];let reveiller;
  enfant.stdout.setEncoding('utf8');enfant.stderr.setEncoding('utf8');
  enfant.stdout.on('data',s=>{sortie+=s;for(let i;(i=sortie.indexOf('\n'))!==-1;){lignes.push(sortie.slice(0,i));sortie=sortie.slice(i+1)}if(lignes.length)reveiller?.()});
  enfant.stderr.on('data',s=>erreur+=s);
  fin=new Promise(ok=>enfant.once('close',(code,signal)=>ok({code,signal})));
  const lire=()=>attendre(new Promise((ok,ko)=>{if(lignes.length)return ok(JSON.parse(lignes.shift()));reveiller=()=>{reveiller=null;try{ok(JSON.parse(lignes.shift()))}catch(e){ko(e)}}}));
  try{
    const accent=Buffer.from(JSON.stringify({id:'été',requete:{action:'etat'}})+'\n');
    const coupure=accent.indexOf(Buffer.from('é'))+1;
    await ecrire(enfant.stdin,accent.subarray(0,coupure));await ecrire(enfant.stdin,accent.subarray(coupure));
    let r=await lire();assert.equal(r.id,'été');assert.equal(r.ok,true);assert.equal(r.revision,0);assert.equal(enfant.exitCode,null,'le flux doit rester ouvert après la réponse');

    const bloc=[{id:'a',requete:{action:'etat'}},{id:'b',requete:{action:'etat'}}].map(x=>JSON.stringify(x)+'\n').join('');
    await ecrire(enfant.stdin,bloc);assert.deepEqual([(await lire()).id,(await lire()).id],['a','b']);

    await ecrire(enfant.stdin,Buffer.concat([Buffer.alloc(17*1024*1024+1,32),Buffer.from('\n'),Buffer.from('{"id":"apres-grand","requete":{"action":"etat"}}\n')]));
    r=await lire();assert.equal(r.ok,false);assert.match(r.erreur,/17 Mio/);
    r=await lire();assert.equal(r.id,'apres-grand');assert.equal(r.ok,true);

    const modif={action:'deplacer',objet:1,mode:'aretes',indices:[0],attendu:1,delta:[0,0,.2]};
    await ecrire(enfant.stdin,JSON.stringify({id:'modif',revision:0,requete:modif})+'\n');r=await lire();assert.equal(r.ok,true);assert.equal(r.revision,1);
    await ecrire(enfant.stdin,JSON.stringify({id:'perime',revision:0,requete:modif})+'\n');r=await lire();assert.equal(r.ok,false);assert.equal(r.revision,1);

    await ecrire(enfant.stdin,JSON.stringify({id:'dernier',requete:{action:'etat'}}));enfant.stdin.end();
    r=await lire();assert.equal(r.id,'dernier');assert.equal(r.ok,true);
    const sortieFin=await attendre(fin);assert.equal(sortieFin.code,0,erreur||sortie);
  }finally{if(enfant.exitCode===null){enfant.kill();await attendre(fin)}}
}
run().then(()=>console.log('Flux Galbe persistant, UTF-8 fragmenté, lot, limite, révision, dernière ligne et délais OK.')).catch(e=>{console.error(e);process.exitCode=1});
