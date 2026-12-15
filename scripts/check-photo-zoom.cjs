const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const ts=require('../club-console/node_modules/typescript');
const jsx=require('../club-console/node_modules/react/jsx-runtime');
for(const app of ['club-console','registrar-console']){
  const slots=[],effects=[],wheel={};let index=0;
  const hooks={useState(initial){const i=index++;if(!(i in slots))slots[i]=initial;return [slots[i],next=>{slots[i]=typeof next==='function'?next(slots[i]):next}]},useRef(initial){const i=index++;if(!(i in slots))slots[i]={current:initial};return slots[i]},useEffect(fn){if(!effects.length)effects.push(fn)}};
  let resized;
  const ctx={exports:{},ResizeObserver:class{constructor(callback){resized=callback}observe(){}disconnect(){}},require:name=>name==='react'?hooks:name==='react/jsx-runtime'?jsx:(()=>{throw Error(name)})()};
  vm.createContext(ctx);vm.runInContext(ts.transpileModule(fs.readFileSync(__dirname+'/../'+app+'/components/ZoomableImage.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,ctx);
  const bound=ctx.exports.boundPhotoView,fit=ctx.exports.fitPhoto,anchor=ctx.exports.zoomAtPoint;
  assert.deepEqual(JSON.parse(JSON.stringify(fit(400,300,800,1200))),{width:200,height:300},'portrait fully fits');
  assert.deepEqual(JSON.parse(JSON.stringify(fit(400,300,1600,900))),{width:400,height:225},'landscape fully fits');
  assert.deepEqual(JSON.parse(JSON.stringify(fit(0,0,0,0))),{width:0,height:0});
  const anchored=anchor({zoom:1,x:0,y:0},2,80,-30);
  assert.equal((80-anchored.x)/anchored.zoom,80,'zoom preserves photo point under cursor');
  assert.equal((-30-anchored.y)/anchored.zoom,-30);
  const plain=v=>JSON.parse(JSON.stringify(v));
  assert.deepEqual(plain(bound({zoom:.1,x:100,y:100},400,300,800,600)),{zoom:1,x:0,y:0});
  assert.deepEqual(plain(bound({zoom:9,x:9999,y:-9999},400,300,800,600)),{zoom:4,x:600,y:-450});
  assert.deepEqual(plain(bound({zoom:2,x:9999,y:9999},800,300,400,800)),{zoom:2,x:0,y:150},'portrait image cannot pan across horizontal letterboxing');
  assert.deepEqual(plain(bound({zoom:2,x:10,y:10},0,0,0,0)),{zoom:2,x:0,y:0});
  let captures=0,releases=0,prevented=0,stopped=0;
  const frame={clientWidth:400,clientHeight:300,focus(){},getBoundingClientRect:()=>({left:0,top:0,width:400,height:300}),addEventListener:(name,fn)=>{wheel[name]=fn},removeEventListener(){},setPointerCapture(){captures++},hasPointerCapture:()=>true,releasePointerCapture(){releases++}};
  function render(){index=0;const tree=ctx.exports.ZoomableImage({src:'synthetic-photo',alt:'QA image'});const nodes=[];function walk(n){if(!n||typeof n!=='object')return;if(Array.isArray(n)){n.forEach(walk);return}nodes.push(n);walk(n.props?.children)}walk(tree);const stage=nodes.find(n=>n.props.className==='photo-zoom-stage');stage.props.ref.current=frame;nodes.find(n=>n.type==='img').props.ref.current={naturalWidth:800,naturalHeight:600};return {nodes,stage,button:name=>nodes.find(n=>n.type==='button'&&n.props['aria-label']===name),zoom:()=>Number(nodes.find(n=>n.type==='output').props.children[0]||0)};}
  const event=(extra={})=>({button:0,pointerId:1,clientX:10,clientY:20,currentTarget:frame,preventDefault(){prevented++},stopPropagation(){stopped++},...extra});
  let view=render();view.stage.props.onPointerDown(event());view.stage.props.onPointerMove(event({clientX:500}));assert.equal(slots[0].x,0,'fit photo stays centered despite dragging');view.stage.props.onPointerUp(event());
  for(let n=0;n<20;n++){view.button('Zoom in').props.onClick();view=render();}
  assert.equal(slots[0].zoom,4);assert.equal(view.button('Zoom in').props.disabled,true);
  view.button('Reset zoom').props.onClick();view=render();view.stage.props.onDoubleClick();view=render();assert.equal(slots[0].zoom,2);
  view.stage.props.onPointerDown(event());view.stage.props.onPointerMove(event({clientX:1010,clientY:1020}));view=render();assert.deepEqual(plain(slots[0]),{zoom:2,x:200,y:150});assert.ok(captures>=2);
  view.stage.props.onPointerUp(event());assert.ok(releases>=2);
  view.stage.props.onKeyDown(event({key:'ArrowLeft'}));assert.ok(stopped>0,'zoomed arrow handling must not switch outer photo');
  view.stage.props.onDoubleClick();view=render();assert.deepEqual(plain(slots[0]),{zoom:1,x:0,y:0});
  view.nodes.find(n=>n.type==='img').props.onLoad();view=render();const fittedImage=view.nodes.find(n=>n.type==='img');assert.equal(fittedImage.props.style.width,400);assert.equal(fittedImage.props.style.height,300);
  let slider=view.nodes.find(n=>n.type==='input'&&n.props.type==='range');slider.props.onChange({target:{value:'3.5'}});view=render();assert.equal(slots[0].zoom,3.5);slider.props.onKeyDown(event({key:'ArrowRight'}));assert.ok(stopped>0);
  view.button('Reset zoom').props.onClick();view=render();
  view.stage.props.onPointerDown(event({pointerId:10,clientX:150,clientY:150}));view=render();view.stage.props.onPointerDown(event({pointerId:11,clientX:250,clientY:150}));view=render();view.stage.props.onPointerMove(event({pointerId:11,clientX:350,clientY:150}));view=render();assert.equal(slots[0].zoom,2,'two-finger distance doubles zoom');assert.equal(slots[0].x,50,'pinch center follows fingers');
  view.stage.props.onPointerUp(event({pointerId:11}));view.stage.props.onLostPointerCapture(event({pointerId:11}));view=render();const beforePan=slots[0].x;view.stage.props.onPointerMove(event({pointerId:10,clientX:100,clientY:150}));view=render();assert.ok(slots[0].x<beforePan,'remaining finger continues panning after pinch');view.stage.props.onPointerUp(event({pointerId:10}));view.button('Reset zoom').props.onClick();view=render();
  const cleanup=effects[0]();wheel.wheel(event({ctrlKey:true,deltaY:-100,clientX:200,clientY:150}));assert.equal(slots[0].zoom,1,'browser zoom shortcut is preserved');wheel.wheel(event({ctrlKey:false,metaKey:false,deltaY:-100,clientX:200,clientY:150}));assert.equal(slots[0].zoom,1.25);
  for(let n=0;n<8;n++){view=render();view.button('Zoom out').props.onClick();}view=render();assert.equal(slots[0].zoom,1);assert.equal(view.button('Zoom out').props.disabled,true);assert.equal(slots[0].x,0);assert.equal(slots[0].y,0);
  frame.clientWidth=240;frame.clientHeight=480;resized();view=render();const responsive=view.nodes.find(n=>n.type==='img');assert.equal(responsive.props.style.width,240);assert.equal(responsive.props.style.height,180);assert.equal(slots[0].x,0);assert.equal(slots[0].y,0);
  cleanup();assert.ok(prevented>0);
}
console.log('PASS: both viewers fit portrait/landscape without cropping; clamp zoom/pan, anchor wheel/pinch, continue one-finger panning, support slider/keyboard/reset and preserve browser zoom.');
