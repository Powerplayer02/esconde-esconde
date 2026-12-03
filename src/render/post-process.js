// Um passe WebGL opcional sobre o renderer 2D. A ausência/perda de WebGL mantém o canvas original.
export class PostProcess {
  constructor(source) {
    this.source = source; this.enabled = false; this.drawCalls = 0;
    const output = document.createElement('canvas'); output.id = 'world-post'; output.setAttribute('aria-hidden', 'true'); source.after(output); this.output = output;
    const gl = output.getContext('webgl', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
    if (!gl) return;
    this.gl = gl;
    try {
      const shader = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error('Shader indisponível'); return s; };
      const program = gl.createProgram(); gl.attachShader(program, shader(gl.VERTEX_SHADER, 'attribute vec2 p; varying vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}'));
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `precision mediump float;uniform sampler2D scene;uniform vec2 pixel;uniform vec3 tint;uniform float time;uniform float motion;varying vec2 uv;
        void main(){vec3 c=texture2D(scene,uv).rgb;vec3 bloom=vec3(0.);bloom+=max(texture2D(scene,uv+pixel*3.).rgb-.65,0.);bloom+=max(texture2D(scene,uv-pixel*3.).rgb-.65,0.);bloom+=max(texture2D(scene,uv+vec2(pixel.x*3.,-pixel.y*3.)).rgb-.65,0.);bloom+=max(texture2D(scene,uv+vec2(-pixel.x*3.,pixel.y*3.)).rgb-.65,0.);float v=1.-.23*dot(uv-.5,uv-.5);float grain=(fract(sin(dot(uv+time,vec2(12.9898,78.233)))*43758.54)-.5)*.008*motion;gl_FragColor=vec4((c+bloom*.12)*tint*v+grain,1.);}`));
      gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('Passe indisponível');
      gl.useProgram(program); this.program = program;
      const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
      const p = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
      this.texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.texture); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.uniforms = Object.fromEntries(['pixel','tint','time','motion'].map(k => [k, gl.getUniformLocation(program, k)])); this.enabled = true;
    } catch { this.enabled = false; }
    output.addEventListener('webglcontextlost', e => { e.preventDefault(); this.enabled = false; output.hidden = true; });
  }
  draw(time, tint, settings = {}) {
    const active = this.enabled && settings.effects !== false; this.output.hidden = !active; this.drawCalls = 0;
    if (!active) return;
    const gl = this.gl, { width, height } = this.source;
    if (this.output.width !== width || this.output.height !== height) { this.output.width = width; this.output.height = height; gl.viewport(0, 0, width, height); }
    gl.bindTexture(gl.TEXTURE_2D, this.texture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.source);
    gl.uniform2f(this.uniforms.pixel, 1 / width, 1 / height); gl.uniform3fv(this.uniforms.tint, tint); gl.uniform1f(this.uniforms.time, time % 100); gl.uniform1f(this.uniforms.motion, settings.reduceMotion ? 0 : 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); this.drawCalls = 1;
  }
}
