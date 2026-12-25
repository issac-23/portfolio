/** Software GL (SwiftShader, llvmpipe, a blocklisted GPU) shades every pixel on the CPU: the level is drawn lighter there (see `lite`). */
export function softwareGL(c: WebGLRenderingContext | WebGL2RenderingContext) {
  const ext = c.getExtension('WEBGL_debug_renderer_info')
  return /swiftshader|basic render|llvmpipe|softpipe|software/i.test(String(c.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : c.RENDERER)))
}
