import { PostProcess } from './post-process.js';
import { THEME } from '../ui/theme.js';
import { BALANCE as B } from '../config/balance.js';
import { distance, clamp } from '../core/math.js';

const COLORS = ['#9ce9cb', '#ffb59c', '#c6acfc', '#f0d38b', '#9dc6ed', '#e4a7c5', '#b5cf95', '#e6d3b3', '#b4bdff', '#e79b80'];
function rounded(ctx, x, y, w, h, r, fill, stroke = null) {
  ctx.beginPath(); ctx.roundRect(x,y,w,h,r); if(fill){ctx.fillStyle=fill;ctx.fill();} if(stroke){ctx.strokeStyle=stroke;ctx.stroke();}
}
export class Renderer {
  constructor(canvas) {
    this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false}); this.fog=document.createElement('canvas');this.fogCtx=this.fog.getContext('2d');
    this.width=0;this.height=0;this.camera={x:0,y:0,scale:1};this.time=0;this.mapLayer=null;this.debug=false;
    this.post=new PostProcess(canvas);this.effects=Array.from({length:64},()=>({life:0,x:0,y:0,kind:"hide"}));this.flash=0;
    this.resize();window.addEventListener('resize',()=>this.resize());
  }
  resize(){this.width=window.innerWidth;this.height=window.innerHeight;this.dpr=Math.min(window.devicePixelRatio||1,window.innerWidth<800?1.25:1.5);this.canvas.width=Math.floor(this.width*this.dpr);this.canvas.height=Math.floor(this.height*this.dpr);this.fog.width=this.canvas.width;this.fog.height=this.canvas.height;}
  bake(map){
    const canvas=document.createElement('canvas');canvas.width=map.width;canvas.height=map.height;const c=canvas.getContext('2d');const t=map.tile;
    c.fillStyle='#131a20';c.fillRect(0,0,map.width,map.height);
    for(let y=0;y<map.rows;y++)for(let x=0;x<map.cols;x++){
      const value=map.grid[y][x],px=x*t,py=y*t;
      if(value===1)continue;
      c.fillStyle=(x+y)%2?map.data.floor:'#343c43';c.globalAlpha=(x+y)%2?1:.7;c.fillRect(px,py,t,t);c.globalAlpha=1;
      c.strokeStyle='rgba(8,15,23,.2)';c.lineWidth=1;c.strokeRect(px+.5,py+.5,t-1,t-1);
      if(map.data.theme==='house'){
        c.strokeStyle='rgba(191,158,127,.08)';for(let i=1;i<4;i++){c.beginPath();c.moveTo(px+i*10,py);c.lineTo(px+i*10,py+t);c.stroke();}
      }
      if(map.data.theme==='school'&&(x+y)%5===0){c.fillStyle='rgba(128,180,175,.08)';c.fillRect(px+2,py+2,t-4,t-4);}
      if(map.data.theme==='warehouse'&&x%6===0){c.fillStyle='rgba(220,165,90,.09)';c.fillRect(px+3,py+3,3,t-6);}
      if(value===2){rounded(c,px+2,py+5,t-4,t-10,5,'#57646a','#839293');c.strokeStyle='#9db9b1';c.beginPath();c.moveTo(px+10,py+18);c.lineTo(px+30,py+18);c.stroke();}
    }
    // Ombreiras altas e sombras projetadas dão profundidade ao desenho top-down.
    for(let y=0;y<map.rows;y++)for(let x=0;x<map.cols;x++)if(map.grid[y][x]===1){
      c.fillStyle='#151c25';c.fillRect(x*t+7,y*t+9,t,t);c.fillStyle='#46515a';c.fillRect(x*t,y*t,t,t);c.fillStyle='#58636a';c.fillRect(x*t,y*t,t,6);c.fillStyle='#222d38';c.fillRect(x*t,y*t+30,t,10);
      if(x>0&&x<map.cols-1&&y>0&&y<map.rows-1){c.fillStyle='rgba(194,216,205,.06)';c.fillRect(x*t+5,y*t+6,t-10,20);}
    }
    // Janelas e raios de luar são pintados uma única vez.
    for(const x of [4,17,29]){c.fillStyle='#86bfbc';c.fillRect(x*t,5,t*2,9);c.fillStyle='#233b48';c.fillRect(x*t+37,3,5,15);c.fillStyle='rgba(151,214,207,.035)';c.beginPath();c.moveTo(x*t,40);c.lineTo((x+2)*t,40);c.lineTo((x+4)*t,250);c.lineTo((x-1)*t,250);c.fill();}
    const labels=[{x:6,y:4},{x:18,y:4},{x:29,y:4},{x:6,y:21},{x:18,y:21},{x:29,y:21}];
    c.textAlign='center';c.font='500 10px "Segoe UI", sans-serif';c.fillStyle='rgba(221,230,223,.2)';
    labels.forEach((p,i)=>c.fillText(map.data.rooms[i],p.x*t,p.y*t-12));
    this.mapLayer=canvas;this.bakedMap=map;
    const lightmap=document.createElement('canvas');lightmap.width=map.width;lightmap.height=map.height;const l=lightmap.getContext('2d');const palette=THEME.maps[map.data.id];
    for(const [i,point] of [[6,4],[18,4],[30,4],[6,13],[18,13],[30,13],[6,21],[18,21],[30,21]].entries()){
      const pos={x:point[0]*t,y:point[1]*t},radius=130;l.save();l.beginPath();
      for(let ray=0;ray<=40;ray++){const angle=ray/40*Math.PI*2,reach=map.rayDistance(pos,angle,radius);l.lineTo(pos.x+Math.cos(angle)*reach,pos.y+Math.sin(angle)*reach);}l.closePath();l.clip();
      const g=l.createRadialGradient(pos.x,pos.y,0,pos.x,pos.y,radius);g.addColorStop(0,(i%3?palette.warm:palette.cool)+'35');g.addColorStop(1,'transparent');l.fillStyle=g;l.fillRect(pos.x-radius,pos.y-radius,radius*2,radius*2);l.restore();
    }
    this.lightmap=lightmap;this.bakeAtlas();
  }
  screenToWorld(p){return{x:(p.x-this.width/2)/this.camera.scale+this.camera.x,y:(p.y-this.height/2)/this.camera.scale+this.camera.y};}
  draw(game,dt,menu=false,settings={},skin='#9ce9cb'){
    this.time+=dt;if(this.bakedMap!==game.map)this.bake(game.map);
    const c=this.ctx,w=this.width,h=this.height,p=game.player,map=game.map;
    c.setTransform(this.dpr,0,0,this.dpr,0,0);c.fillStyle='#10171e';c.fillRect(0,0,w,h);
    const scale=menu?Math.max(w/map.width,h/map.height)*1.06:clamp(Math.min(w/970,h/720),.55,1.35);
    this.camera.scale=scale;
    const targetX=menu?map.width*.48+Math.sin(this.time*.07)*70:p.x,targetY=menu?map.height*.5+Math.cos(this.time*.06)*40:p.y;
    const smooth=menu?1:Math.min(1,dt*8);
    this.camera.x+=(clamp(targetX,w/(2*scale),Math.max(w/(2*scale),map.width-w/(2*scale)))-this.camera.x)*smooth;
    this.camera.y+=(clamp(targetY,h/(2*scale),Math.max(h/(2*scale),map.height-h/(2*scale)))-this.camera.y)*smooth;
    const shake=!settings.reduceMotion&&p.fear>75&&!menu?Math.sin(this.time*38)*(p.fear-75)*.035:0;
    c.save();c.translate(w/2+shake,h/2);c.scale(scale,scale);c.translate(-this.camera.x,-this.camera.y);
    c.drawImage(this.mapLayer,0,0);
    c.save();c.globalCompositeOperation="lighter";c.drawImage(this.lightmap,0,0);c.restore();
    for(let i=0;i<4;i++)if(map.blackouts[i]>0){c.fillStyle='rgba(0,4,12,.55)';c.fillRect(i%2*map.width/2,Math.floor(i/2)*map.height/2,map.width/2,map.height/2);}
    for(const hideout of map.hideouts){
      const kinds=['wardrobe','bed','bush','crate','table','pipe'],index=kinds.indexOf(hideout.type);
      c.drawImage(this.atlas,index*80,0,80,80,hideout.x-40,hideout.y-40,80,80);
      if(!menu&&p.role==='seeker'&&hideout.uses>=B.markedUses){c.strokeStyle=THEME.colors.warning;c.lineWidth=2;c.beginPath();c.moveTo(hideout.x+18,hideout.y+12);c.lineTo(hideout.x+25,hideout.y+19);c.moveTo(hideout.x+23,hideout.y+9);c.lineTo(hideout.x+30,hideout.y+16);c.stroke();}
      if(!menu&&p.role==='hider'&&distance(p,hideout)<58&&map.lineOfSight(p,hideout)){c.strokeStyle=THEME.colors.primary;c.lineWidth=2;c.beginPath();c.ellipse(hideout.x,hideout.y,31,26,0,0,Math.PI*2);c.stroke();}
    }
    for(const door of map.doors){const vertical=door.height>door.width,dw=vertical?10:door.width-4,dh=vertical?door.height-4:10;rounded(c,door.x-dw/2,door.y-dh/2,dw,dh,2,door.locked?'#be8069':'#7f998e');if(door.locked){c.fillStyle='#f0d3a0';c.font='15px sans-serif';c.textAlign='center';c.fillText('â–£',door.x,door.y+5);}}
    for(const f of map.furniture){rounded(c,f.x-24,f.y-16,48,32,4,f.active>0?'#b77f6b':'#717d78','#a3ac94');c.fillStyle='#3c4f4d';c.fillRect(f.x-18,f.y-10,36,17);if(f.active>0){c.strokeStyle='#f0cb83';c.setLineDash([4,4]);c.strokeRect(f.x-26,f.y-19,52,38);c.setLineDash([]);}}
    if(game.options.mode==='hunt'||menu)for(const o of map.objectives){
      const active=game.activeObjective()?.id===o.id;
      if(active){c.fillStyle=`rgba(158,232,201,${.06+Math.sin(this.time*2)*.02})`;c.beginPath();c.arc(o.x,o.y,35,0,Math.PI*2);c.fill();}
      rounded(c,o.x-15,o.y-14,30,28,5,o.complete?'#557c69':active?'#aac9ac':'#5a6468');c.fillStyle='#1b3332';c.textAlign='center';c.font='bold 18px sans-serif';c.fillText(['ÏŸ','âš¿','â–¥'][o.id],o.x,o.y+7);
      if(active&&!menu){c.font='12px "Segoe UI",sans-serif';c.fillStyle='#d9ecdc';c.fillText(o.name,o.x,o.y-30);}
    }
    if(!menu&&p.role==='seeker')for(const f of game.footprints)if(distance(p,f)<B.tile*B.flashlightRange&&map.lineOfSight(p,f)){
      c.save();c.globalAlpha=f.life/B.footprintDuration*.5;c.translate(f.x,f.y);c.rotate(f.angle);c.fillStyle='#c3b7a0';c.fillRect(-4,-5,7,3);c.fillRect(1,2,7,3);c.restore();
    }
    for(const trap of game.traps)if(menu||p.role==='hider'||distance(p,trap)<80){c.strokeStyle='#c69e79';c.lineWidth=2;c.beginPath();c.moveTo(trap.x-15,trap.y-6);c.lineTo(trap.x+15,trap.y+6);c.stroke();if(trap.type==='bucket')rounded(c,trap.x-7,trap.y-9,14,18,3,'#87959c');}
    for(const n of game.noises)if(menu||(n.actorId===p.id&&p.role==='hider')){c.strokeStyle=`rgba(156,233,203,${n.life/B.noiseDuration*.22})`;c.lineWidth=1.5;c.beginPath();c.arc(n.x,n.y,(1-n.life/B.noiseDuration)*45+12,0,Math.PI*2);c.stroke();}
    // Os cones ficam sob os personagens e são interrompidos pelas paredes.
    for(const seeker of game.seekers())if(menu||seeker.human||game.visible(p,seeker))this.drawVision(c,game,seeker,menu);
    for(const actor of game.actors){
      if(actor.captured)continue;
      const visible=menu||actor.human||game.visible(p,actor)||(p.role==='seeker'&&game.canReveal(p,actor));
      if(!visible)continue;
      if(actor.hiding&&!menu){if(actor.human){c.strokeStyle='#a7edcf';c.lineWidth=2;c.setLineDash([4,5]);c.beginPath();c.arc(actor.x,actor.y,25+Math.sin(this.time*2)*2,0,Math.PI*2);c.stroke();c.setLineDash([]);}else if(game.canReveal(p,actor))this.drawActor(c,actor,'#bc9dff',true);continue;}
      this.drawActor(c,actor,actor.human?skin:COLORS[actor.id%COLORS.length],false,settings.colorblind);
      if(actor.action){c.fillStyle='#14211f';c.fillRect(actor.x-20,actor.y-31,40,5);c.fillStyle='#9ce9cb';c.fillRect(actor.x-20,actor.y-31,40*(1-actor.action.left/actor.action.duration),5);}
      if(this.debug){c.strokeStyle='#f3ce72';c.beginPath();c.arc(actor.x,actor.y,actor.radius,0,Math.PI*2);c.stroke();c.fillStyle='#fff';c.font='11px monospace';c.fillText(`${actor.id} ${actor.state}`,actor.x,actor.y-40);c.strokeStyle='#d1a8f4';c.beginPath();c.moveTo(actor.x,actor.y);for(const node of actor.path)c.lineTo(node.x,node.y);c.stroke();}
    }
    if(this.debug)for(const n of game.noises){c.strokeStyle='rgba(255,194,113,.3)';c.beginPath();c.arc(n.x,n.y,n.radius,0,Math.PI*2);c.stroke();}
    if(map.compact){const b=map.bounds;c.strokeStyle='#d4ac74';c.lineWidth=5;c.strokeRect(b.x*40,b.y*40,b.w*40,b.h*40);}
    for(const effect of this.effects)if(effect.life>0){effect.life-=dt;c.globalAlpha=Math.max(0,effect.life/.45);c.strokeStyle=effect.kind==='tag'?THEME.colors.danger:THEME.colors.primary;c.lineWidth=2;c.beginPath();c.arc(effect.x,effect.y,8+(1-effect.life/.45)*30,0,Math.PI*2);c.stroke();c.globalAlpha=1;}
    c.restore();
    if(!menu)this.drawFog(game,settings);
    const vignette=c.createRadialGradient(w/2,h/2,h*.15,w/2,h/2,Math.max(w,h)*.65);vignette.addColorStop(0,'rgba(7,12,21,0)');vignette.addColorStop(1,menu?'rgba(7,12,21,.55)':'rgba(7,12,21,.72)');c.fillStyle=vignette;c.fillRect(0,0,w,h);
    if(!settings.reduceMotion){c.fillStyle='rgba(178,205,197,.17)';for(let i=0;i<26;i++){const x=(i*173.2+this.time*(i%3+1)*3)%w,y=(i*97.6+Math.sin(this.time*.3+i)*13)%h;c.fillRect(x,y,1.5,1.5);}}
    if(this.flash>0){this.flash-=dt;if(!settings.reduceMotion){c.fillStyle='rgba(240,245,237,.35)';c.fillRect(0,0,w,h);}}
    this.post.draw(this.time,THEME.maps[map.data.id].tint,settings);
  }
  drawHideout(c,h,marked=false){
    c.save();c.translate(h.x,h.y);c.fillStyle='rgba(4,9,16,.32)';c.beginPath();c.ellipse(4,9,29,16,0,0,Math.PI*2);c.fill();
    if(h.type==='wardrobe'){rounded(c,-19,-23,38,46,4,'#826b65','#a18b77');rounded(c,-15,-19,13,36,2,'#655b5a');rounded(c,2,-19,13,36,2,'#716260');c.fillStyle='#d1bc8c';c.fillRect(-5,-2,3,5);c.fillRect(3,-2,3,5);}
    if(h.type==='bed'){rounded(c,-19,-29,38,58,5,'#847a69');rounded(c,-16,-25,32,50,4,'#a0b5b0');rounded(c,-13,-22,26,13,3,'#d3d2bb');rounded(c,-16,-4,32,26,3,'#607e80');c.fillStyle='rgba(214,226,208,.2)';c.fillRect(-15,0,30,3);}
    if(h.type==='bush'){for(let i=0;i<7;i++){const a=i*Math.PI*2/7;c.fillStyle=i%2?'#557d67':'#466d5f';c.beginPath();c.arc(Math.cos(a)*12,Math.sin(a)*11,13,0,Math.PI*2);c.fill();}c.fillStyle='#7da37c';c.beginPath();c.arc(-3,-6,9,0,Math.PI*2);c.fill();}
    if(h.type==='crate'){rounded(c,-21,-20,42,40,3,'#8a775d','#b19c77');c.strokeStyle='#5a5147';c.lineWidth=3;c.strokeRect(-16,-15,32,30);c.beginPath();c.moveTo(-16,-15);c.lineTo(16,15);c.moveTo(16,-15);c.lineTo(-16,15);c.stroke();}
    if(h.type==='table'){rounded(c,-29,-19,58,38,5,'#4b4c43');rounded(c,-29,-24,58,34,5,'#8e8970','#b2a087');c.fillStyle='#d2ceae';c.fillRect(-17,-16,13,17);c.fillStyle='#708777';c.beginPath();c.arc(16,-6,6,0,Math.PI*2);c.fill();}
    if(h.type==='pipe'){rounded(c,-24,-15,48,30,8,'#68818b','#9caab0');rounded(c,-20,-11,40,22,5,'#344b5a');c.strokeStyle='#82959a';c.lineWidth=3;for(let i=-15;i<=15;i+=7){c.beginPath();c.moveTo(i,-10);c.lineTo(i,10);c.stroke();}}
    if(marked&&h.uses>=B.markedUses){c.strokeStyle='#e1bc8d';c.lineWidth=1.4;c.beginPath();c.moveTo(18,15);c.lineTo(23,20);c.moveTo(21,12);c.lineTo(26,17);c.moveTo(24,9);c.lineTo(29,14);c.stroke();}
    c.restore();
  }
  bakeAtlas(){
    const atlas=document.createElement('canvas');atlas.width=576;this.atlasColors=[...new Set([...COLORS,'#9ce9cb','#ff9a87','#c5afff','#f4cd79'])];atlas.height=80+this.atlasColors.length*128;
    const c=atlas.getContext('2d'),time=this.time;
    ['wardrobe','bed','bush','crate','table','pipe'].forEach((type,i)=>this.drawHideout(c,{x:i*80+40,y:40,type,uses:0}));
    this.atlasColors.forEach((color,row)=>{for(let r=0;r<2;r++)for(let f=0;f<9;f++){
      this.time=f*.13;c.save();c.translate(f*64,80+(row*2+r)*64);
      this.drawActorVector(c,{x:32,y:30,angle:-Math.PI/2,moving:f>=1&&f<=4,sprinting:false,crouched:f>=5&&f<=6,role:r?'seeker':'hider',flashlight:r===1,human:false,warning:0,invulnerable:0,stunned:0},color);c.restore();
    }});this.time=time;this.atlas=atlas;
  }
  drawActor(c,a,color,reveal=false,colorblind=false){
    if(reveal||this.debug){this.drawActorVector(c,a,color,reveal,colorblind);return;}
    let row=this.atlasColors.indexOf(color);if(row<0)row=0;row=row*2+(a.role==='seeker'?1:0);
    const frame=a.crouched?5+Math.floor(this.time*5)%2:a.moving?1+Math.floor(this.time*(a.sprinting?16:9))%4:0;
    c.save();c.translate(a.x,a.y);c.rotate(a.angle+Math.PI/2);if(a.invulnerable>0&&Math.floor(this.time*10)%2===0)c.globalAlpha=.45;
    c.drawImage(this.atlas,frame*64,80+row*64,64,64,-32,-30,64,64);c.restore();
    if(a.human){c.fillStyle=THEME.colors.primary;c.font='bold 14px system-ui';c.textAlign='center';c.fillText('◇',a.x,a.y-30);}
    if(colorblind){c.fillStyle='#fff';c.font='bold 14px system-ui';c.textAlign='center';c.fillText(a.role==='seeker'?'P':'E',a.x,a.y+6);}
    if(a.warning>0){c.strokeStyle=THEME.colors.danger;c.lineWidth=3;c.beginPath();c.arc(a.x,a.y,35,-Math.PI/2,-Math.PI/2+a.warning/B.reactionWindow*Math.PI*2);c.stroke();}
  }
  event(event,player){
    if(!['hide','tag','trap','warning','noise','capture'].includes(event.type))return;
    const free=this.effects.find(p=>p.life<=0);if(free){free.life=.45;free.x=player.x;free.y=player.y;free.kind=event.type;}
    if(event.type==='tag'||event.type==='capture')this.flash=.08;
  }
  drawActorVector(c,a,color,reveal=false,colorblind=false){
    const t=this.time,step=a.moving?Math.sin(t*(a.sprinting?19:11)):0;
    c.save();c.translate(a.x,a.y);if(a.invulnerable>0&&Math.floor(t*10)%2===0)c.globalAlpha=.45;
    c.fillStyle='rgba(4,9,16,.4)';c.beginPath();c.ellipse(2,11,15,8,0,0,Math.PI*2);c.fill();
    c.rotate(a.angle+Math.PI/2);
    rounded(c,-9,5+step*2,7,11,3,'#26343e');rounded(c,2,5-step*2,7,11,3,'#26343e');
    rounded(c,-15,-3,7,13,3,color);rounded(c,8,-3,7,13,3,color);
    rounded(c,-11,-9,22,a.crouched?19:25,8,a.role==='seeker'?'#e49b86':color,'rgba(235,255,243,.2)');
    rounded(c,-9,-15,18,15,7,a.role==='seeker'?'#f0b8a0':color);rounded(c,-7,-13,14,7,3,'#1b3442');c.fillStyle='#b5e4df';c.fillRect(-5,-12,5,2);
    if(a.role==='seeker'){c.strokeStyle='#422a2c';c.lineWidth=2;c.beginPath();c.moveTo(-7,4);c.lineTo(7,4);c.stroke();if(a.flashlight){rounded(c,11,-7,6,15,2,'#d4c69c');}}
    if(colorblind){c.fillStyle='#153338';c.font='bold 12px sans-serif';c.textAlign='center';c.fillText(a.role==='seeker'?'P':'E',0,10);}
    c.restore();
    if(a.human){c.fillStyle='#d3ffe9';c.beginPath();c.moveTo(a.x,a.y-30);c.lineTo(a.x-4,a.y-36);c.lineTo(a.x+4,a.y-36);c.fill();}
    if(a.stunned>0){c.fillStyle='#f2d390';c.font='18px sans-serif';c.textAlign='center';c.fillText('âœ¦',a.x,a.y-26);}
    if(a.warning>0){c.strokeStyle='#ffad91';c.lineWidth=3;c.beginPath();c.arc(a.x,a.y,35,-Math.PI/2,-Math.PI/2+a.warning/B.reactionWindow*Math.PI*2);c.stroke();}
  }
  drawVision(c,game,a,menu){
    const range=(a.flashlight?B.flashlightRange:B.visionRange)*B.tile*(game.map.blackouts[game.map.sector(a)]>0&&!a.flashlight?0.5:1),angle=a.flashlight?B.flashlightAngle:B.visionAngle;
    c.save();const gradient=c.createRadialGradient(a.x,a.y,0,a.x,a.y,range);gradient.addColorStop(0,'rgba(255,213,148,.17)');gradient.addColorStop(1,'rgba(255,213,148,0)');c.fillStyle=gradient;c.beginPath();c.moveTo(a.x,a.y);
    for(let i=0;i<=40;i++){const ray=a.angle-angle/2+angle*i/40,reach=game.map.rayDistance(a,ray,range);c.lineTo(a.x+Math.cos(ray)*reach,a.y+Math.sin(ray)*reach);}
    c.closePath();c.fill();c.restore();
  }
  drawFog(game,settings){
    const c=this.ctx,p=game.player,w=this.width,h=this.height;
    if(p.role==='seeker'&&game.phase==='preparation'){c.fillStyle='#0d141b';c.fillRect(0,0,w,h);return;}
    const fc=this.fogCtx,d=this.dpr,scale=this.camera.scale;
    fc.setTransform(d,0,0,d,0,0);fc.clearRect(0,0,w,h);fc.globalCompositeOperation='source-over';fc.fillStyle=p.role==='seeker'?'rgba(5,10,20,.88)':'rgba(5,10,20,.56)';fc.fillRect(0,0,w,h);
    const sx=(p.x-this.camera.x)*scale+w/2,sy=(p.y-this.camera.y)*scale+h/2;
    fc.globalCompositeOperation='destination-out';
    if(p.role==='hider'){
      const r=(p.exhaustion>0?220:430)*scale,g=fc.createRadialGradient(sx,sy,20,sx,sy,r);g.addColorStop(0,'rgba(0,0,0,1)');g.addColorStop(.65,'rgba(0,0,0,.7)');g.addColorStop(1,'rgba(0,0,0,0)');fc.fillStyle=g;fc.beginPath();fc.arc(sx,sy,r,0,Math.PI*2);fc.fill();
    }else{
      const black=game.map.blackouts[game.map.sector(p)]>0&&!p.flashlight;
      const range=(p.flashlight?B.flashlightRange:B.visionRange)*B.tile*(black?0.5:1),angle=p.flashlight?B.flashlightAngle:B.visionAngle;
      fc.fillStyle='#000';fc.beginPath();fc.moveTo(sx,sy);for(let i=0;i<=60;i++){const ray=p.angle-angle/2+angle*i/60,reach=game.map.rayDistance(p,ray,range);fc.lineTo(sx+Math.cos(ray)*reach*scale,sy+Math.sin(ray)*reach*scale);}fc.closePath();fc.fill();
      const r=B.peripheralRange*B.tile*scale,g=fc.createRadialGradient(sx,sy,0,sx,sy,r);g.addColorStop(0,'#000');g.addColorStop(1,'transparent');fc.fillStyle=g;fc.beginPath();fc.arc(sx,sy,r,0,Math.PI*2);fc.fill();
    }
    fc.globalCompositeOperation='source-over';c.save();c.setTransform(1,0,0,1,0,0);c.drawImage(this.fog,0,0);c.restore();
  }
}
