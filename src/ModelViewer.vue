<script setup lang="ts">
import {ref,onMounted,onBeforeUnmount} from 'vue'
import * as THREE from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {assetURL} from './archive'
import {fetchGLB} from './model-viewer'

const props=defineProps<{path:string}>()
const host=ref<HTMLDivElement|null>(null)
const busy=ref(true),error=ref(''),progress=ref(''),spin=ref(false)
const abort=new AbortController()
let renderer:THREE.WebGLRenderer|undefined,controls:OrbitControls|undefined,observer:ResizeObserver|undefined
let scene:THREE.Scene|undefined,model:THREE.Object3D|undefined,camera:THREE.PerspectiveCamera|undefined
let frame=0,dead=false
function disposeModel(root:THREE.Object3D){
  const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>(),skeletons=new Set<THREE.Skeleton>()
  root.traverse(object=>{
    const mesh=object as THREE.Mesh
    if(mesh.geometry)geometries.add(mesh.geometry)
    if(mesh.material)for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
      materials.add(material)
      for(const value of Object.values(material))if(value instanceof THREE.Texture)textures.add(value)
    }
    if((object as THREE.SkinnedMesh).isSkinnedMesh)skeletons.add((object as THREE.SkinnedMesh).skeleton)
  })
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose())
  const images=new Set<ImageBitmap>()
  textures.forEach(t=>{if(typeof ImageBitmap!=='undefined'&&t.image instanceof ImageBitmap)images.add(t.image);t.dispose()})
  images.forEach(i=>i.close());skeletons.forEach(s=>s.dispose())
}
function fit(){
  if(!camera||!controls||!model)return
  const bounds=new THREE.Box3().setFromObject(model)
  const sphere=bounds.getBoundingSphere(new THREE.Sphere())
  if(bounds.isEmpty()||!Number.isFinite(sphere.radius))throw Error('模型没有可观赏的几何')
  const radius=Math.max(sphere.radius,0.0001)
  const half=Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*Math.min(1,camera.aspect))
  const distance=radius/Math.sin(half)*1.15
  camera.position.copy(sphere.center).add(new THREE.Vector3(1,.65,1).normalize().multiplyScalar(distance))
  camera.near=Math.max(radius/1000,.000001);camera.far=distance+radius*100;camera.updateProjectionMatrix()
  controls.target.copy(sphere.center);controls.minDistance=radius*.05;controls.maxDistance=distance*20
  controls.update();controls.saveState()
}
let rendering=false
function render(){
  if(dead||!renderer||!scene||!camera||!controls)return
  rendering=true
  try{controls.autoRotate=spin.value;controls.update();renderer.render(scene,camera)}finally{rendering=false}
  if(spin.value)frame=requestAnimationFrame(render)
}
function invalidate(){if(dead||rendering)return;cancelAnimationFrame(frame);frame=requestAnimationFrame(render)}
function release(){
  cancelAnimationFrame(frame);observer?.disconnect();controls?.dispose()
  if(model){disposeModel(model);model=undefined}
  scene?.clear()
  if(renderer){renderer.domElement.removeEventListener('webglcontextlost',contextLost);renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();renderer=undefined}
}
function contextLost(event:Event){event.preventDefault();error.value='三维图形上下文已丢失，请关闭后重新打开。';abort.abort();release();busy.value=false}
function resize(){
  if(!host.value||!renderer||!camera)return
  const width=Math.max(1,host.value.clientWidth),height=Math.max(1,host.value.clientHeight)
  renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();invalidate()
}
function toggleSpin(){spin.value=!spin.value;invalidate()}
onMounted(async()=>{
  try{
    const buffer=await fetchGLB(assetURL(props.path),AbortSignal.any([abort.signal,AbortSignal.timeout(120000)]),(loaded,total)=>{
      progress.value=total?Math.min(100,Math.round(loaded/total*100))+'%':(loaded/1048576).toFixed(1)+' MiB'
    })
    if(dead)return
    const manager=new THREE.LoadingManager()
    manager.setURLModifier(url=>{if(!/^(blob:|data:)/.test(url))throw Error('模型包含外部依赖');return url})
    const gltf=await new GLTFLoader(manager).parseAsync(buffer,'')
    if(dead||abort.signal.aborted){disposeModel(gltf.scene);return}
    model=gltf.scene
    scene=new THREE.Scene();scene.background=new THREE.Color(0x101727)
    scene.add(model,new THREE.HemisphereLight(0xe6efff,0x485064,2.2))
    const key=new THREE.DirectionalLight(0xffffff,2.5);key.position.set(3,5,4);scene.add(key)
    const fill=new THREE.DirectionalLight(0xaac9ff,1);fill.position.set(-4,2,-3);scene.add(fill)
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:false})
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));renderer.toneMapping=THREE.ACESFilmicToneMapping
    renderer.domElement.setAttribute('aria-label','交互式三维模型')
    renderer.domElement.addEventListener('webglcontextlost',contextLost)
    host.value!.append(renderer.domElement)
    camera=new THREE.PerspectiveCamera(40,1,.001,1000)
    controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=false
    controls.addEventListener('change',invalidate)
    observer=new ResizeObserver(resize);observer.observe(host.value!)
    resize();fit();invalidate()
  }catch(e){
    if(!dead){error.value=e instanceof Error?e.message:String(e);release()}
  }finally{if(!dead)busy.value=false}
})
onBeforeUnmount(()=>{dead=true;abort.abort();release()})
</script>
<template>
  <div class="model-viewer" @keydown.left.stop @keydown.right.stop>
    <div ref="host" class="model-canvas"/>
    <div v-if="busy||error" class="model-status" :role="error?'alert':'status'">
      <span>{{ error || '正在读取三维作品 '+progress }}</span>
    </div>
    <div v-if="!busy&&!error" class="model-tools">
      <button type="button" @click="controls?.reset();invalidate()">重置视角</button>
      <button type="button" :aria-pressed="spin" @click="toggleSpin">{{ spin?'停止旋转':'自动旋转' }}</button>
      <span>拖动旋转 · 滚轮缩放 · 右键平移</span>
    </div>
  </div>
</template>
