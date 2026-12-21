export type Point=[number,number,number];
type Transform={position:Point;rotation:Point;scale:Point};
type NodeProps={id:string;name?:string;transform?:Transform;children?:string[];visible?:boolean};

function createIdentityTransform():Transform {
  return {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  };
}

export function Camera(props:NodeProps & {target:Point;fov?:number;near?:number;far?:number}) {
  return {
    id: props.id,
    kind: "camera",
    ...(props.name !== undefined && { name: props.name }),
    transform: props.transform ?? createIdentityTransform(),
    visible: props.visible ?? true,
    children: props.children ?? [],
    fov: props.fov ?? 50,
    near: props.near ?? 0.1,
    far: props.far ?? 1000,
    target: props.target ?? [0, 0, 0],
  };
}

export function Shape(props:NodeProps & {geometryRef?:string;materialRef?:string;geometry?:object;material?:object;castShadow?:boolean;receiveShadow?:boolean;rigidBody?:object}) {
  return {
    id: props.id,
    kind: "mesh",
    ...(props.name !== undefined && { name: props.name }),
    transform: props.transform ?? createIdentityTransform(),
    visible: props.visible ?? true,
    children: props.children ?? [],
    geometryRef: props.geometryRef ?? "box",
    materialRef: props.materialRef ?? "default",
    ...(props.geometry !== undefined && { geometry: props.geometry }),
    ...(props.material !== undefined && { material: props.material }),
    ...(props.castShadow !== undefined && { castShadow: props.castShadow }),
    ...(props.receiveShadow !== undefined && { receiveShadow: props.receiveShadow }),
    ...(props.rigidBody !== undefined && { rigidBody: props.rigidBody }),
  };
}
