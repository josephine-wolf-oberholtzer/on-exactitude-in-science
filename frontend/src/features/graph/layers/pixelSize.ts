import {
	type BufferGeometry,
	type Mesh,
	type OrthographicCamera,
	type ShaderMaterial,
	Vector2,
} from "three";

/**
 * Keep the ``uPixel`` uniform of a mesh's material at the size of a pixel in world
 * units, which changes with the zoom and the window. Shaders use it to draw things
 * of a size on the screen, such as hairlines and minimum sizes.
 */
export const trackPixelSize = (
	mesh: Mesh<BufferGeometry, ShaderMaterial>,
): void => {
	const size = new Vector2();
	mesh.onBeforeRender = (renderer, _scene, camera) => {
		const { left, right } = camera as OrthographicCamera;
		renderer.getSize(size);
		if (size.x > 0) {
			mesh.material.uniforms.uPixel.value = (right - left) / size.x;
		}
	};
};
