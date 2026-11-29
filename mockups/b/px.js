// low-res corridor, dithered to two colours, door + runner as hard pixel sprites
const BAYER=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5].map(v=>(v+.5)/16);
function pxHall(cv,o){o=Object.assign({w:100,h:78,door:true,runner:true,open:.0},o);const W=cv.width=o.w,H=cv.height=o.h,c=cv.getContext('2d');
  const cx=W/2,cy=H*.42,f=W*.45,P=(X,Y,z)=>[cx+X*f/z,cy+Y*f/z];
  const lum=new Float32Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const dx=(x-cx)/f,dy=(y-cy)/f;let z,l;
    const zf=dy>0?1.2/dy:1e9,zc=dy<0?1/-dy:1e9,zw=Math.abs(dx)>0?1.1/Math.abs(dx):1e9;z=Math.min(zf,zc,zw,9);
    l=.95/z; if(z===zc)l*=.45; if(z===zw)l*=.8;
    // ribs every 1.2 units of depth
    if(z<9&&(z%1.4)<.12)l*=.25;
    // lamp pools
    if(z===zf){[2.5,5,7.5].forEach(L=>{l+=.55*Math.exp(-((z-L)**2)*2.5)/Math.sqrt(L)})}
    lum[y*W+x]=Math.min(1,l);}
  const im=c.createImageData(W,H);const Y=[242,255,61],K=[11,11,11];
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const t=BAYER[(y%4)*4+x%4],v=lum[y*W+x]>t*1.05?Y:K,i=(y*W+x)*4;im.data[i]=v[0];im.data[i+1]=v[1];im.data[i+2]=v[2];im.data[i+3]=255}
  c.putImageData(im,0,0);
  if(o.door){const d0=P(-.42,-.55,7),d1=P(.42,1.2,7),x0=Math.round(d0[0]),y0=Math.round(d0[1]),x1=Math.round(d1[0]),y1=Math.round(d1[1]);
    c.fillStyle='#0b0b0b';c.fillRect(x0-2,y0-2,x1-x0+4,y1-y0+2);c.fillStyle='#ff3b1d';c.fillRect(x0,y0,x1-x0,y1-y0);
    c.fillStyle='#0b0b0b';c.fillRect(x0+2,y0+2,x1-x0-4,1);c.fillRect(x1-3,Math.round((y0+y1)/2),1,1);
    // number 3 above the door, 3x5 font
    const N=(o.num===5)?['111','100','111','001','111']:['111','001','111','001','111'];N.forEach((r,j)=>[...r].forEach((b,i)=>{if(b==='1'){c.fillStyle='#ff3b1d';c.fillRect(Math.round(cx)-1+i,y0-7+j,1,1)}}));}
  if(o.runner){const S=['....XXXX....','...XXXXXX...','...XXXXXX...','...XXXXXX...','....XXXX....','..XXXXXXXX..','.XXXXXXXXXX.','.XXXXXXXXXX.','XX.XXXXXX.XX','XX.XXXXXX.XX','XX.XXXXXX.XX','X..XXXXXX..X','...XXXXXX...','...XX..XX...','...XX..XX...','...XX..XX...','...XX..XX...','..XXX..XXX..'];
    const sc=o.sc||2,ox=Math.round(cx-6*sc)+(o.rx||0),oy=H-S.length*sc-(o.ry||2);
    const put=(dx,dy,col)=>{c.fillStyle=col;S.forEach((r,j)=>[...r].forEach((b,i)=>{if(b==='X')c.fillRect(ox+i*sc+dx,oy+j*sc+dy,sc,sc)}))};
    [[-1,0],[1,0],[0,-1],[0,1]].forEach(([a,b])=>put(a,b,'#f2ff3d'));put(0,0,'#0b0b0b');}
}
