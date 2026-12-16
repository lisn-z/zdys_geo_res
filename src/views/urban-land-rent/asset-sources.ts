/** Surface colour maps served through the OSS proxy. Official 1K JPGs, unmodified. */
export const URBAN_ASSET_SOURCES = [
  {
    name: 'Concrete Wall 006',
    author: 'Charlotte Baglioni (photography), Dario Barresi (processing)',
    path: '/geo-resources-folder/images/urban-land-rent/concrete-diffuse.jpg',
    source: 'https://polyhaven.com/a/concrete_wall_006',
    download: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/concrete_wall_006/concrete_wall_006_diff_1k.jpg',
    license: 'CC0-1.0',
    licenseUrl: 'https://polyhaven.com/license',
    resolution: [1024, 1024],
    physicalSizeMeters: [2, 2],
    bytes: 769415,
    md5: '62ac61307a3321ecec26e1abd045f2ab',
  },
  {
    name: 'Asphalt 02',
    author: 'Rob Tuytel',
    path: '/geo-resources-folder/images/urban-land-rent/asphalt-diffuse.jpg',
    source: 'https://polyhaven.com/a/asphalt_02',
    download: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_diff_1k.jpg',
    license: 'CC0-1.0',
    licenseUrl: 'https://polyhaven.com/license',
    resolution: [1024, 1024],
    physicalSizeMeters: [3, 3],
    bytes: 731707,
    md5: 'fa19772d4817754c3efab708c651f5a8',
  },
] as const

/** Existing project texture served through the configured OSS proxy. */
export const REUSED_LANDSCAPE_TEXTURES = [
  { name: '地表植被纹理', path: '/geo-resources-folder/images/karst-evolution/forest.png', fromLesson: 'karst-evolution' },
] as const
