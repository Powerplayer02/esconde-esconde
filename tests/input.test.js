import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/core/input.js';

// Simula eventos de ponteiros independentes, sem depender de um navegador no CI.
class Element extends EventTarget {
  constructor(action) {
    super();this.dataset={touch:action};this.disabled=false;this.attributes={};this.styles={};
    const classes=new Set();this.classList={add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c),toggle:(c,on)=>{if(on??!classes.has(c))classes.add(c);else classes.delete(c);}};
    this.style={setProperty:(key,value)=>this.styles[key]=value};
  }
  setPointerCapture() {}
  setAttribute(key,value) { this.attributes[key]=value; }
  getBoundingClientRect() { return {left:0,top:0,width:100,height:100}; }
}
function setup(t,coarse=false) {
  const previous={window:globalThis.window,document:globalThis.document};
  const buttons=['crouch','breath','sprint','interact','vault','context'].map(a=>new Element(a));
  const stick=new Element(),aim=new Element(),canvas=new Element(),body=new Element(),media=new EventTarget();media.matches=coarse;
  globalThis.window=new EventTarget();window.matchMedia=()=>media;
  globalThis.document={body,querySelectorAll:()=>buttons,querySelector:s=>s==='#joystick'?stick:s==='#aim-pad'?aim:buttons.find(b=>s.includes(`"${b.dataset.touch}"`))};
  t.after(()=>{globalThis.window=previous.window;globalThis.document=previous.document;});
  const input=new Input(canvas);input.active=true;
  const fire=(element,type,pointerId,x=50,y=50)=>{const event=new Event(type,{cancelable:true});Object.assign(event,{pointerId,clientX:x,clientY:y,pointerType:'touch'});element.dispatchEvent(event);};
  return {input,stick,aim,buttons,body,fire};
}

test('celular detectado automaticamente e preferência manual respeitada',t=>{
  const {input,body}=setup(t,true);assert.equal(input.touchEnabled,true);assert.ok(body.classList.contains('touch-mode'));
  input.setTouchMode('keyboard');assert.equal(input.touchEnabled,false);
  input.setTouchMode('touch');assert.equal(input.touchEnabled,true);
});

test('movimento, corrida e visão aceitam três dedos e cancelamento libera os comandos',t=>{
  const {input,stick,aim,buttons,fire}=setup(t),sprint=buttons.find(b=>b.dataset.touch==='sprint');
  fire(stick,'pointerdown',1,90,50);fire(sprint,'pointerdown',2);fire(aim,'pointerdown',3,50,90);
  const command=input.command();assert.equal(command.x,1);assert.equal(command.sprint,true);assert.equal(command.angle,Math.PI/2);
  fire(stick,'pointercancel',1);fire(sprint,'lostpointercapture',2);fire(aim,'pointerup',3);
  const released=input.command();assert.equal(released.x,0);assert.equal(released.sprint,false);assert.equal(released.angle,undefined);assert.equal(stick.styles['--jx'],'0px');
});

test('dois dedos no mesmo botão e perda de foco não deixam ações presas',t=>{
  const {input,stick,buttons,fire}=setup(t),breath=buttons.find(b=>b.dataset.touch==='breath'),crouch=buttons.find(b=>b.dataset.touch==='crouch');
  fire(breath,'pointerdown',1);fire(breath,'pointerdown',2);fire(breath,'pointerup',1);assert.equal(input.command().breath,true);
  fire(crouch,'pointerdown',3);assert.equal(input.command().crouch,true);fire(crouch,'pointerup',3);assert.equal(input.command().crouch,true);
  fire(stick,'pointerdown',4,90,50);window.dispatchEvent(new Event('blur'));
  assert.equal(input.command().breath,false);assert.equal(input.command().x,0);assert.equal(breath.classList.contains('is-down'),false);assert.equal(stick.styles['--jx'],'0px');
});
