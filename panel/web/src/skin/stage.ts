// Draws a player in 3D with WebGL, without any library: six boxes, one picture.
import {build, STRIDE, type Part} from './model'

const VERTEX = `
attribute vec3 place, look;
attribute vec2 spot;
uniform float joint, swing, yaw, pitch, wide;
varying vec2 at;
varying float light;
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void main() {
  vec3 p = place, n = look;
  p.y -= joint;
  p.yz = turn(swing) * p.yz;
  n.yz = turn(swing) * n.yz;
  p.y += joint - 16.0;
  p.xz = turn(yaw) * p.xz;
  n.xz = turn(yaw) * n.xz;
  p.yz = turn(pitch) * p.yz;
  n.yz = turn(pitch) * n.yz;
  at = spot;
  light = 0.68 + 0.32 * max(0.0, dot(n, normalize(vec3(-0.35, 0.65, 0.75))));
  float away = 62.0 - p.z;
  gl_Position = vec4(p.x * 3.1 / wide, p.y * 3.1, (away * 120.0 - 4000.0) / 80.0, away);
}`
const FRAGMENT = `
precision mediump float;
uniform sampler2D skin;
varying vec2 at;
varying float light;
void main() {
  vec4 color = texture2D(skin, at);
  if (color.a < 0.5) discard;
  gl_FragColor = vec4(color.rgb * light, 1.0);
}`

/** Standing still, the arms and the legs move a little, each one against the one next to it. */
const SWING: Record<Part['name'], number> = {head: 0, body: 0, rightArm: 1, leftArm: -1, rightLeg: -.6, leftLeg: .6}

export interface Stage {
  /** @param yaw where it is turned to @param pitch seen from above or from below, both in radians @param time in seconds, for the movement */
  draw: (yaw: number, pitch: number, time: number) => void
  end: () => void
}

/** Nothing if the browser has no 3D. */
export function stage(canvas: HTMLCanvasElement, skin: HTMLCanvasElement, slim: boolean): Stage | undefined {
  const gl = canvas.getContext('webgl', {alpha: true, antialias: true})
  if (!gl) return
  const program = gl.createProgram()!
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(kind)!
    gl.shaderSource(shader, text)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  gl.useProgram(program)

  const {numbers, parts} = build(slim)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, numbers, gl.STATIC_DRAW)
  for (const [name, size, from] of [['place', 3, 0], ['look', 3, 3], ['spot', 2, 6]] as const) {
    const where = gl.getAttribLocation(program, name)
    gl.enableVertexAttribArray(where)
    gl.vertexAttribPointer(where, size, gl.FLOAT, false, STRIDE * 4, from * 4)
  }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, skin)
  for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST)
  for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE)
  gl.enable(gl.DEPTH_TEST)
  const at = (name: string) => gl.getUniformLocation(program, name), joint = at('joint'), swing = at('swing'), turned = at('yaw'), tilted = at('pitch'), wide = at('wide')

  return {
    draw(yaw, pitch, time) {
      const sharp = Math.min(devicePixelRatio || 1, 2), width = Math.round(canvas.clientWidth * sharp), height = Math.round(canvas.clientHeight * sharp)
      if (!width || !height) return
      if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height]
      gl.viewport(0, 0, width, height)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.uniform1f(turned, yaw)
      gl.uniform1f(tilted, pitch)
      gl.uniform1f(wide, width / height)
      for (const part of parts) {
        gl.uniform1f(joint, part.joint)
        gl.uniform1f(swing, SWING[part.name] * Math.sin(time * 1.6) * .22)
        gl.drawArrays(gl.TRIANGLES, part.first, part.count)
      }
    },
    end: () => gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
