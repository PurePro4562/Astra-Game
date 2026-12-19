/* Physically sourced pavement detail. Texture decoding is local and optional. */
(() => {
  "use strict";
  const api=globalThis.Midnight||(globalThis.Midnight={});
  const names=["uAsphaltColor","uAsphaltNormal","uAsphaltRough","uPatchColor","uPatchNormal","uConcreteColor","uConcreteNormal","uConcreteRough"];
  const code=`
    uniform float uSurfaceMask;
    uniform sampler2D uAsphaltColor; uniform sampler2D uAsphaltNormal; uniform sampler2D uAsphaltRough;
    uniform sampler2D uPatchColor; uniform sampler2D uPatchNormal;
    uniform sampler2D uConcreteColor; uniform sampler2D uConcreteNormal; uniform sampler2D uConcreteRough;
    vec3 pavementDetail(vec3 lit,vec3 w,float height,float range,float rawGray,float roof){
      float lod=1.-smoothstep(45.,220.,range);
      if(uSurfaceMask<.5||((height>.106||height<-.08)&&roof<.5)||lod<.006)return lit;
      // The line meshes sit just above each road. Use the same world-space
      // asphalt sample on both sides of a paint edge, including Broadway.
      bool ink=roof<.5 && rawGray>.28 &&
        ((height>.014 && height<.0245) || abs(height-.093)<.0015);
      if(rawGray>.285&&roof<.5&&!ink)return lit;
      vec2 xz=w.xz;
      float pavement=step(.051,height)*step(height,.073)+step(.185,rawGray)*step(height,0.);
      bool concrete=pavement>.5||roof>.5;
      // Origin at 7th / W45, matching the 2.65 m Asphalt 02 repeat in Blender.
      vec2 uv=concrete?xz/9.:(xz-vec2(414.,462.))/13.25;
      vec3 albedo,detail;float rough;
      if(concrete){
        albedo=texture2D(uConcreteColor,uv).rgb;detail=texture2D(uConcreteNormal,uv).xyz;
        rough=texture2D(uConcreteRough,uv).r;
      }else{
        albedo=texture2D(uAsphaltColor,uv).rgb;detail=texture2D(uAsphaltNormal,uv).xyz;
        rough=texture2D(uAsphaltRough,uv).r;
        // Broad world-space patches; no repeating meter-scale crack grid.
        float patchMix=smoothstep(.675,.9,gritNoise(xz*.014))*(.45+.55*gritNoise(xz*.055));
        if(patchMix>.015&&range<135.){
          albedo=mix(albedo,texture2D(uPatchColor,uv*.49).rgb,patchMix);
          detail=mix(detail,texture2D(uPatchNormal,uv*.49).xyz,patchMix);
          rough=mix(rough,.83,patchMix*.42);
        }
      }
      vec3 dn=detail*2.-1.;
      float gain=concrete?.86:1.38;
      vec3 n=normalize(vec3(dn.x*gain,max(.22,dn.z),-dn.y*gain));
      vec3 l=normalize(vec3(-.74,.34,-.59));
      vec3 v=normalize(uEye-w);
      float grazing=clamp(1.-max(dot(n,v),0.),0.,1.);
      float micro=dot(n,l)-.34;
      float wetness=smoothstep(.30,.82,gritNoise(xz*.036))*(concrete?.22:.54);
      float shoeR=mix(clamp(rough,.24,.96),.25,wetness);
      float reflected=pow(max(dot(n,normalize(l+v)),0.),mix(68.,10.,shoeR))*(1.-shoeR);
      float brightness=dot(albedo,vec3(.299,.587,.114));
      if(ink){
        float chips=gritNoise(xz*4.1)*.45+gritNoise(xz*.81)*.35+gritNoise(xz*.19)*.20;
        float worn=smoothstep(.23,.475,chips)*smoothstep(.055,.27,brightness);
        vec3 road=max(vec3(.03),lit-vec3(rawGray)+vec3(.138,.154,.193));
        lit=mix(road,lit,mix(.25,.97,worn));
        wetness*=1.-.32*worn;
      }
      vec3 life=lit*(.53+brightness*1.52)+(brightness-.24)*vec3(.13,.15,.17)+micro*(concrete?.11:.245);
      life=mix(life,life*.80,wetness*.39);
      if(!concrete)life*=.91+.16*gritNoise(xz*.085);
      life+=reflected*vec3(.105,.118,.141)*(.25+.75*grazing)*(.24+wetness);
      return mix(lit,max(vec3(.020,.024,.027),life),lod*(concrete?.77:.98));
    }
  `;
  function create(gl,program) {
    const maps=api.SurfaceMaps;
    const aniso=gl.getExtension('EXT_texture_filter_anisotropic');
    const strength=gl.getUniformLocation(program,"uSurfaceMask"),buffers=[];
    let ready=false;
    if(!maps||gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)<names.length)return {bind(){gl.uniform1f(strength,0);}};
    const urls=[maps.asphalt?.color,maps.asphalt?.normal,maps.asphalt?.rough,maps.patch?.color,maps.patch?.normal,
      maps.concrete?.color,maps.concrete?.normal,maps.concrete?.rough];
    const positions=names.map(k=>gl.getUniformLocation(program,k));
    const loads=urls.map((url,i)=>{
      const target=gl.createTexture();buffers.push(target);
      gl.bindTexture(gl.TEXTURE_2D,target);
      const normal=[1,4,6].includes(i),defaultPx=normal?[128,128,255,255]:[165,165,165,255];
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(defaultPx));
      for(const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,filter,gl.LINEAR);
      if(typeof url!=="string"||!url.startsWith("data:image/"))return Promise.resolve(false);
      return new Promise(ok=>{
        const img=new Image();
        img.onload=()=>{
          gl.bindTexture(gl.TEXTURE_2D,target);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
          if((img.width&(img.width-1))===0&&(img.height&(img.height-1))===0){
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
            if(aniso && i<3)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,
              Math.min(4,gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
          }else{
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
          }
          ok(true);
        };
        img.onerror=()=>ok(false);img.src=url;
      });
    });
    Promise.all(loads).then(v=>{ready=v[0]&&v[1]&&v[2];});
    function bind(enable){
      gl.uniform1f(strength,enable&&ready?1:0);
      if(!enable||!ready)return;
      for(let i=0;i<buffers.length;i++){
        gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,buffers[i]);gl.uniform1i(positions[i],i);
      }
      gl.activeTexture(gl.TEXTURE0);
    }
    return {bind,get ready(){return ready;}};
  }
  api.Surface3D={code,create};
})();
