// one-point perspective corridor, lit by ceiling lamps, door at the end leaking amber
function hall(cv,o){
  o=Object.assign({vy:.36,f:230,dim:1,runner:true,doorZ:9.5,ajar:1},o||{});
  const W=cv.width=cv.clientWidth*2,H=cv.height=cv.clientHeight*2,c=cv.getContext('2d');
  c.scale(2,2);const w=W/2,h=H/2,cx=w/2,cy=h*o.vy,f=o.f;
  const P=(X,Y,z)=>[cx+X*f/z,cy+Y*f/z];
  const quad=(pts,fill)=>{c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.closePath();c.fillStyle=fill;c.fill()};
  c.fillStyle='#050404';c.fillRect(0,0,w,h);
  const Yf=o.Yf||1,Yc=o.Yc||-1.25,X=1.15,lamps=[2.6,5.2,7.8];
  const light=z=>{let l=.05;lamps.forEach(L=>l+=.55*Math.exp(-((z-L)**2)/1.1)/Math.max(L,1)*1.9);l+=.6*Math.exp(-((z-o.doorZ)**2)/.6)*o.ajar*.5;return Math.min(1,l*o.dim)};
  const col=(l,warm)=>{const a=warm?[255,170,80]:[200,190,175];return `rgb(${a.map(v=>Math.round(v*l*.55)).join(',')})`};
  for(let z=o.doorZ;z>.6;z-=.25){const z1=z,z0=Math.max(.6,z-.25),l=light(z-.12);
    quad([P(-X,Yf,z0),P(X,Yf,z0),P(X,Yf,z1),P(-X,Yf,z1)],col(l*.9));
    quad([P(-X,Yc,z0),P(X,Yc,z0),P(X,Yc,z1),P(-X,Yc,z1)],col(l*.35));
    quad([P(-X,Yc,z0),P(-X,Yf,z0),P(-X,Yf,z1),P(-X,Yc,z1)],col(l*.7));
    quad([P(X,Yc,z0),P(X,Yf,z0),P(X,Yf,z1),P(X,Yc,z1)],col(l*.62));}
  // side doors + baseboards
  [1.8,3.4,5.0,6.6,8.2].forEach((z,i)=>{if(z>o.doorZ-.6)return;[-1,1].forEach(s=>{if((i+s)%2)return;const a=z,b=z+.55;
    quad([P(s*X,Yf-1.6,a),P(s*X,Yf,a),P(s*X,Yf,b),P(s*X,-.55,b)],'rgba(0,0,0,.55)');
    const k=P(s*X*.999,.25,b-.08);c.fillStyle=`rgba(255,200,140,${.5*light(z)})`;c.fillRect(k[0]-1,k[1],2,2);});});
  // seams
  c.strokeStyle='rgba(0,0,0,.35)';c.lineWidth=1;for(let z=1;z<o.doorZ;z+=.8){const a=P(-X,Yf,z),b=P(X,Yf,z);c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.stroke();}
  // end wall + door
  const e0=P(-X,Yc,o.doorZ),e1=P(X,Yf,o.doorZ);c.fillStyle=col(light(o.doorZ)*.5);c.fillRect(e0[0],e0[1],e1[0]-e0[0],e1[1]-e0[1]);
  const d0=P(-.48,Yf-1.75,o.doorZ),d1=P(.42,Yf,o.doorZ),dw=d1[0]-d0[0],dh=d1[1]-d0[1];
  c.fillStyle='#000';c.fillRect(d0[0]-3,d0[1]-3,dw+6,dh+3);
  if(o.ajar){const gap=dw*.16*o.ajar;const g=c.createLinearGradient(d0[0],0,d0[0]+gap,0);g.addColorStop(0,'#fff3d8');g.addColorStop(1,'#ffa53a');c.fillStyle=g;c.fillRect(d1[0]-gap,d0[1],gap,dh);
    c.fillStyle='#0a0806';c.beginPath();c.moveTo(d0[0],d0[1]);c.lineTo(d1[0]-gap,d0[1]+2);c.lineTo(d1[0]-gap,d1[1]-1);c.lineTo(d0[0],d1[1]);c.fill();
    // spill on floor
    c.save();c.globalCompositeOperation='lighter';const sp=c.createRadialGradient(d1[0]-gap/2,d1[1],2,d1[0]-gap/2,d1[1],h*.55);sp.addColorStop(0,'rgba(255,165,58,.55)');sp.addColorStop(.3,'rgba(255,140,40,.14)');sp.addColorStop(1,'rgba(255,120,30,0)');
    c.fillStyle=sp;c.beginPath();c.moveTo(d1[0]-gap,d1[1]);c.lineTo(d1[0],d1[1]);c.lineTo(cx+w*.9,h);c.lineTo(cx-w*.1,h);c.fill();c.restore();}
  // plate number above door
  c.fillStyle='rgba(255,165,58,.85)';c.font=`${Math.round(dw*.18)}px Anton`;c.textAlign='center';c.fillText(o.num||'3',d0[0]+dw/2,d0[1]-dh*.06);
  // lamp cones
  c.save();c.globalCompositeOperation='lighter';lamps.forEach(L=>{if(L>o.doorZ)return;const t=P(0,Yc,L),b0=P(-.75,Yf,L-.3),b1=P(.75,Yf,L+.3);
    const g=c.createLinearGradient(0,t[1],0,b0[1]);g.addColorStop(0,`rgba(255,236,205,${.22*o.dim})`);g.addColorStop(1,'rgba(255,236,205,0)');c.fillStyle=g;c.beginPath();c.moveTo(t[0]-f/L*.1,t[1]);c.lineTo(t[0]+f/L*.1,t[1]);c.lineTo(b1[0],b0[1]);c.lineTo(b0[0],b0[1]);c.fill();
    const l0=P(-.16,Yc,L-.08),l1=P(.16,Yc,L+.08);c.fillStyle=`rgba(255,246,228,${.9*o.dim})`;c.fillRect(l0[0],l0[1],l1[0]-l0[0],Math.max(1.5,4/L));
    const pool=P(0,Yf,L);const r=c.createRadialGradient(pool[0],pool[1],1,pool[0],pool[1],f/L*.9);r.addColorStop(0,`rgba(255,230,190,${.18*o.dim})`);r.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=r;c.fillRect(0,0,w,h);});c.restore();
  // runner (back view) with long shadow toward camera
  if(o.runner){const z=o.rz||2.35,s=f/z,feet=P(o.rx||0,Yf,z);const x=feet[0],y=feet[1];
    c.fillStyle='rgba(0,0,0,.6)';c.beginPath();c.moveTo(x-.13*s,y);c.lineTo(x+.13*s,y);c.lineTo(x+.5*s,h+20);c.lineTo(x-.42*s,h+20);c.fill();
    const fig=()=>{c.beginPath();
      c.ellipse(x,y-1.62*s,.105*s,.125*s,0,0,7);
      c.moveTo(x-.24*s,y-1.38*s);c.quadraticCurveTo(x,y-1.47*s,x+.24*s,y-1.38*s);c.lineTo(x+.28*s,y-.82*s);c.lineTo(x+.2*s,y-.8*s);c.lineTo(x+.16*s,y-.9*s);
      c.lineTo(x+.15*s,y);c.lineTo(x+.03*s,y);c.lineTo(x,y-.62*s);c.lineTo(x-.03*s,y);c.lineTo(x-.15*s,y);c.lineTo(x-.16*s,y-.9*s);c.lineTo(x-.2*s,y-.8*s);c.lineTo(x-.28*s,y-.82*s);c.closePath();};
    c.save();c.shadowColor='rgba(255,165,58,.9)';c.shadowBlur=10;fig();c.fillStyle='#000';c.fill();c.restore();fig();c.fillStyle='#030202';c.fill();
    c.strokeStyle='rgba(255,180,90,.55)';c.lineWidth=1;c.beginPath();c.ellipse(x,y-1.62*s,.105*s,.125*s,0,-1.2,.9);c.stroke();}
}
function grain(){const g=document.getElementById('grain');if(!g)return;const w=g.width=215,h=g.height=466,c=g.getContext('2d'),im=c.createImageData(w,h);
  (function loop(){for(let i=0;i<im.data.length;i+=4){const v=Math.random()*255;im.data[i]=im.data[i+1]=im.data[i+2]=v;im.data[i+3]=60}c.putImageData(im,0,0);setTimeout(()=>requestAnimationFrame(loop),70)})();}
