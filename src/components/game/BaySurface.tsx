import { useEffect, useRef, useState } from "react";
import type { Engine } from "@/game/engine";

// Один проход по экрану. Маска оставляет берег и деревянный нос неподвижными.
const water = `
uniform sampler2D photo;
uniform float seconds, strength, night, cloud, rain, mist, snow, flash;
uniform vec2 crop;
varying vec2 v;
void main(){
 vec2 p=(v-.5)*crop+.5;
 float d=.546-p.y;
 float mask=smoothstep(.005,.095,d)*(1.-smoothstep(.765,.787,1.-p.y-abs(p.x-.5)*.76));
 float x=p.x*34.; float y=log(max(.1,d+.14))*59.;
 float a=sin(x+y+seconds*1.7)+.65*sin(1.6*y-x*2.1+seconds*2.3);
 float b=cos(3.5*y+x+a+seconds*2.);
 p+=mask*strength*vec2(.0016*b,.0019*a+.0006*b);
 vec3 c=texture2D(photo,p).rgb;
 c+=mask*max(0.,a-1.12)*.16*smoothstep(.35,.85,c.r);
 c=mix(c,vec3(1.,.83,.67),.21*mist*exp(-20.*abs(d)));
 c=mix(c,vec3(dot(c,vec3(.3,.6,.1)))*vec3(.64,.79,.91),cloud);
 c=mix(c,c*vec3(.17,.35,.54)+vec3(.005,.035,.085),night);
 if (rain>0.) {
 vec2 uv=vec2(v.x+v.y*.16,v.y+seconds*1.32)*vec2(170.,6.);
 float n=fract(sin(dot(floor(uv),vec2(42.31,13.8)))*1375.);
 c+=rain*step(.72,n)*step(fract(uv.x),.18)*step(fract(uv.y),.22)*.28;
 }
 if(snow>0.){
 vec2 q=v*vec2(85.,50.); q.y+=seconds*5.; q.x+=sin(seconds+floor(q.y)*.5);
 float r=fract(sin(dot(floor(q),vec2(19.2,85.6)))*1726.);
 c+=snow*step(.82,r)*(1.-smoothstep(.03,.14,length(fract(q)-.5)));
 }
 gl_FragColor=vec4(c+flash*.24,1.);
}`;
export default function BaySurface({
  game,
  low,
  fallback,
}: {
  game: Engine;
  low: boolean;
  fallback: () => void;
}) {
  const [portrait, setPortrait] = useState(
    () => typeof window !== "undefined" && innerWidth < innerHeight,
  );
  useEffect(() => {
    const resize = () => setPortrait(innerWidth < innerHeight);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const image =
    game.s.location === "bay" && portrait
      ? "/bay-mobile.jpg"
      : `/${game.s.location}.jpg`;
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current!;
    let stopped = false,
      dispose = () => {};
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    async function start() {
      const T = await import("three");
      const tex = await new T.TextureLoader().loadAsync(image);
      if (stopped) {
        tex.dispose();
        return;
      }
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
      });
      if (!gl) {
        tex.dispose();
        return;
      }
      const renderer = new T.WebGLRenderer({ canvas, context: gl });
      const scene = new T.Scene(),
        cam = new T.Camera();
      const u = {
        photo: { value: tex },
        seconds: { value: 0 },
        strength: { value: 1 },
        night: { value: 0 },
        rain: { value: 0 },
        mist: { value: 0 },
        snow: { value: 0 },
        flash: { value: 0 },
        cloud: { value: 0 },
        crop: { value: new T.Vector2(1, 1) },
      };
      const mat = new T.ShaderMaterial({
        uniforms: u,
        depthTest: false,
        depthWrite: false,
        vertexShader:
          "varying vec2 v;void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.);}",
        fragmentShader: water,
      });
      const plane = new T.PlaneGeometry(2, 2);
      scene.add(new T.Mesh(plane, mat));
      const size = () => {
        const w = el.clientWidth || 1,
          h = el.clientHeight || 1;
        const scale = Math.min(
          devicePixelRatio,
          Math.sqrt((low ? 620000 : 2400000) / (w * h)),
        );
        renderer.setSize(w * scale, h * scale, false);
        const ratio = w / h / (tex.image.width / tex.image.height);
        u.crop.value.set(Math.min(1, ratio), Math.min(1, 1 / ratio));
      };
      const obs = new ResizeObserver(size);
      obs.observe(el);
      size();
      let last = -1000;
      renderer.setAnimationLoop((now) => {
        if (
          document.hidden ||
          now - last < (game.paused || reduced ? 500 : low ? 48 : 31)
        )
          return;
        last = now;
        const a = game.atmosphere.state;
        u.seconds.value = reduced ? 0 : game.time;
        u.strength.value = 0.65 + Math.min(1, a.waves);
        // Рассвет и закат привязаны к игровым окнам клёва, а не к полярной ночи.
        u.night.value = Math.min(
          a.night,
          Math.max(0, 5 - game.hour, game.hour - 20),
        );
        u.rain.value = a.rain;
        u.snow.value = a.snow;
        u.mist.value = a.fog;
        u.cloud.value =
          game.weather === "fog"
            ? 0
            : Math.min(0.8, a.dark * 0.8 + a.cover * 0.2);
        u.flash.value = reduced ? 0 : game.lightning;
        renderer.render(scene, cam);
        if (!canvas.parentNode) el.appendChild(canvas);
      });
      dispose = () => {
        obs.disconnect();
        renderer.setAnimationLoop(null);
        canvas.remove();
        mat.dispose();
        plane.dispose();
        tex.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
      };
    }
    void start().catch(() => {
      if (!stopped) fallback();
    });
    return () => {
      stopped = true;
      dispose();
    };
  }, [game, low, image, fallback]);
  return (
    <div
      ref={host}
      className="absolute inset-0 bg-cover bg-center [&>canvas]:size-full"
      style={{ backgroundImage: `url(${image})` }}
    />
  );
}
