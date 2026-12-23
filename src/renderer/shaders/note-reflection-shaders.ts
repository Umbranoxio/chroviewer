export const NOTE_REFLECTION_VERT = /* glsl */ `
uniform mat3 _Face;
varying vec3 vDirection;
void main() {
  vDirection = _Face * vec3(position.xy, 1.0);
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const NOTE_REFLECTION_FRAG = /* glsl */ `
uniform sampler2D _Lobes;
uniform float _Ambient;
uniform float _Variance;
varying vec3 vDirection;
void main() {
  vec3 direction = normalize(vDirection);
  float radiance = _Ambient;
  int count = textureSize(_Lobes, 0).y;
  for (int lobe = 0; lobe < count; lobe++) {
    vec4 center = texelFetch(_Lobes, ivec2(0, lobe), 0);
    vec4 axisX = texelFetch(_Lobes, ivec2(1, lobe), 0);
    vec4 axisY = texelFetch(_Lobes, ivec2(2, lobe), 0);
    vec2 variance = vec2(axisX.w, axisY.w);
    vec2 blurred = variance + _Variance;
    vec2 along = vec2(dot(direction, axisX.xyz), dot(direction, axisY.xyz));
    float falloff = dot(along * along + 1e-6, 1.0 / blurred) / (1.000001 + dot(direction, center.xyz));
    radiance += center.w * sqrt(variance.x * variance.y / (blurred.x * blurred.y)) * exp(-falloff);
  }
  gl_FragColor = vec4(vec3(clamp(radiance, 0.009134, 1.0)), 1.0);
}
`;
