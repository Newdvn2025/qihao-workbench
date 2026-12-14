// The site's violet light and constellation, scaled to the workbench.
// One animation loop per page; touch devices and reduced-motion use CSS only.
const reduced=matchMedia('(prefers-reduced-motion: reduce)'),desktop=matchMedia('(min-width: 1024px) and (pointer: fine)');
const canvas=document.querySelector('#constellation'),ctx=canvas?.getContext('2d');
let frame=0,width=0,height=0,points=[],last=0,resizeTimer;
function resize(){if(!canvas||!ctx)return;const ratio=Math.min(devicePixelRatio||1,1.5);width=innerWidth;height=innerHeight;canvas.width=width*ratio;canvas.height=height*ratio;ctx.setTransform(ratio,0,0,ratio,0,0);points=Array.from({length:Math.min(42,Math.floor(width/36))},()=>({x:Math.random()*width,y:Math.random()*height,vx:(Math.random()-.5)*.12,vy:(Math.random()-.5)*.12}));}
function paint(now){frame=0;if(document.hidden||reduced.matches||!desktop.matches)return;if(now-last>40){last=now;ctx.clearRect(0,0,width,height);for(const p of points){p.x=(p.x+p.vx+width)%width;p.y=(p.y+p.vy+height)%height;ctx.fillStyle='rgba(201,174,246,.45)';ctx.beginPath();ctx.arc(p.x,p.y,1.1,0,Math.PI*2);ctx.fill();}for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){const a=points[i],b=points[j],d=Math.hypot(a.x-b.x,a.y-b.y);if(d<150){ctx.strokeStyle=`rgba(173,139,226,${(1-d/150)*.12})`;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}}}frame=requestAnimationFrame(paint);}
function restart(){cancelAnimationFrame(frame);frame=0;if(!ctx)return;if(!desktop.matches||reduced.matches){ctx.clearRect(0,0,width,height);return;}resize();if(!document.hidden)frame=requestAnimationFrame(paint);}
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(restart,180);});
document.addEventListener('visibilitychange',restart);desktop.addEventListener('change',restart);reduced.addEventListener('change',restart);restart();
let observer;
export function refreshMotion(){
 observer?.disconnect();
 if(!reduced.matches&&'IntersectionObserver'in window){observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('revealed');observer.unobserve(entry.target);}}),{threshold:.04});document.querySelectorAll('.panel,.guide').forEach((el,i)=>{if(el.closest('.race-flow-view,.benchmark-search'))return;el.style.setProperty('--enter-delay',Math.min(i,3)*50+'ms');el.classList.add('motion-ready');observer.observe(el);});}
}
let pointerFrame=0,hovered=null,pointer={x:0,y:0};
document.addEventListener('pointermove',event=>{if(!desktop.matches||reduced.matches)return;const card=event.target.closest('.panel,.direction,.topic-card,.guide');if(!card)return;hovered=card;pointer.x=event.clientX;pointer.y=event.clientY;if(!pointerFrame)pointerFrame=requestAnimationFrame(()=>{pointerFrame=0;if(!hovered?.isConnected)return;const r=hovered.getBoundingClientRect();hovered.style.setProperty('--light-x',pointer.x-r.left+'px');hovered.style.setProperty('--light-y',pointer.y-r.top+'px');});},{passive:true});
// Text input keeps the mobile action bars out of the keyboard's way.
const isText=el=>el?.matches('textarea,input:not([type=checkbox]):not([type=file])');
function keyboardState(){document.body.classList.toggle('editing-field',!!isText(document.activeElement));}
document.addEventListener('focusin',keyboardState);document.addEventListener('focusout',()=>requestAnimationFrame(keyboardState));
