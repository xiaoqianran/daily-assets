<script setup lang="ts">
import {ref,onMounted,onBeforeUnmount} from 'vue'
import * as THREE from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {SparkRenderer,SplatMesh,SplatFileType} from '@sparkjsdev/spark'
import {assetURL} from './archive'
import {fetchModelBytes,inspectSplat,splatFormat} from './model-viewer'

const props=defineProps<{path:string}>()
const host=ref<HTMLDivElement|null>(null),busy=ref(true),error=ref(''),progress=ref(''),spin=ref(false)
const abort=new AbortController()
let renderer:THREE.WebGLRenderer|undefined,spark:SparkRenderer|undefined,mesh:SplatMesh|undefined
let scene:THREE.Scene|undefined,camera:THREE.PerspectiveCamera|undefined,controls:OrbitControls|undefined,observer:ResizeObserver|undefined
let frame=0,dead=false,rendering=false
function invalidate(){
  if(dead||error.value||rendering||frame)return
  frame=requestAnimationFrame(render)
}
function render(){
  frame=0
  if(dead||error.value||!renderer||!scene||!camera||!controls)return
  rendering=true
  try{controls.autoRotate=spin.value;controls.update();renderer.render(scene,camera)}
  catch(e){error.value=String(e);release()}
  finally{rendering=false}
  if(spin.value)invalidate()
}
function release(){
  cancelAnimationFrame(frame);frame=0
  observer?.disconnect();observer=undefined
  controls?.dispose();controls=undefined
  mesh?.removeFromParent();mesh?.dispose();mesh=undefined
  spark?.removeFromParent();spark?.dispose();spark=undefined
  scene?.clear();scene=undefined
  if(renderer){renderer.domElement.removeEventListener('webglcontextlost',contextLost);renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();renderer=undefined}
}
function contextLost(e:Event){e.preventDefault();error.value='三维图形上下文丢失，请关闭后重试。';abort.abort();release();busy.value=false}
function resize(){
  if(!host.value||!renderer||!camera)return
  const w=Math.max(1,host.value.clientWidth),h=Math.max(1,host.value.clientHeight)
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();invalidate()
}
function fit(){
  if(!mesh||!camera||!controls)return
  const bounds=mesh.getBoundingBox(true).applyMatrix4(mesh.matrixWorld)
  const sphere=bounds.getBoundingSphere(new THREE.Sphere())
  if(bounds.isEmpty()||!Number.isFinite(sphere.radius)||!sphere.center.toArray().every(Number.isFinite))throw Error('高斯场景包围盒无效')
  const r=Math.max(sphere.radius,.001),half=Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*Math.min(1,camera.aspect))
  const distance=r/Math.sin(half)*1.1
  camera.position.copy(sphere.center).add(new THREE.Vector3(1,.35,1).normalize().multiplyScalar(distance))
  camera.near=Math.max(.000001,r/1000);camera.far=distance+r*100;camera.updateProjectionMatrix()
  controls.target.copy(sphere.center);controls.minDistance=r*.001;controls.maxDistance=distance*20;controls.update();controls.saveState()
}
onMounted(async()=>{
  let loading:SplatMesh|undefined
  try{
    const format=splatFormat({kind:'splat3d',path:props.path})
    if(!format)throw Error('不支持的高斯场景格式')
    const bytes=await fetchModelBytes(assetURL(props.path),AbortSignal.any([abort.signal,AbortSignal.timeout(120000)]),(loaded,total)=>{
      if(!dead)progress.value=total?Math.min(100,Math.round(loaded/total*100))+'%':(loaded/1048576).toFixed(1)+' MiB'
    })
    if(dead)return
    inspectSplat(bytes,format)
    progress.value='解码中'
    const types={ply:SplatFileType.PLY,spz:SplatFileType.SPZ,splat:SplatFileType.SPLAT,ksplat:SplatFileType.KSPLAT}
    loading=new SplatMesh({fileBytes:bytes,fileType:types[format],editable:false,raycastable:false})
    await loading.initialized
    if(dead||abort.signal.aborted){loading.dispose();loading=undefined;return}
    mesh=loading;loading=undefined
    if(!mesh.packedSplats?.numSplats||mesh.packedSplats.numSplats>4000000)throw Error('高斯点数量超出预览限制')
    // Spark examples use the conventional capture-space Y/Z inversion.
    mesh.quaternion.set(1,0,0,0);mesh.updateMatrixWorld(true)
    renderer=new THREE.WebGLRenderer({antialias:false,alpha:false})
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5))
    renderer.domElement.setAttribute('aria-label','交互式三维高斯场景')
    renderer.domElement.addEventListener('webglcontextlost',contextLost)
    host.value!.append(renderer.domElement)
    scene=new THREE.Scene();scene.background=new THREE.Color(0x101727)
    spark=new SparkRenderer({renderer,onDirty:invalidate})
    scene.add(spark,mesh)
    camera=new THREE.PerspectiveCamera(50,1,.001,1000)
    controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=false
    controls.addEventListener('change',invalidate)
    observer=new ResizeObserver(resize);observer.observe(host.value!)
    resize();fit();invalidate()
  }catch(e){
    loading?.dispose()
    if(!dead){error.value=e instanceof Error?e.message:String(e);release()}
  }finally{if(!dead)busy.value=false}
})
onBeforeUnmount(()=>{dead=true;abort.abort();release()})
</script>
<template>
  <div class="model-viewer" @keydown.left.stop @keydown.right.stop>
    <div ref="host" class="model-canvas"/>
    <div v-if="busy||error" class="model-status" :role="error?'alert':'status'">{{ error || '正在读取高斯场景 '+progress }}</div>
    <div v-if="!busy&&!error" class="model-tools">
      <button type="button" @click="controls?.reset();invalidate()">重置视角</button>
      <button type="button" :aria-pressed="spin" @click="spin=!spin;invalidate()">{{ spin?'停止旋转':'自动旋转' }}</button>
      <span>拖动旋转 · 滚轮缩放 · 右键平移</span>
    </div>
  </div>
</template>
