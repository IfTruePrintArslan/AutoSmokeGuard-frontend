// The smoke detector a new analysis uses, from the settings' runtime block.
// The name the server gives; an older server only says whether the smoke map runs.
export function activeDetector(runtime) {
  if (runtime.smoke_detector) return runtime.smoke_detector
  if (runtime.smoke_map === true) return 'Smoke map (DINOv3)'
  return runtime.smoke_map === false ? 'Backup: SmokeUNet' : ''
}
