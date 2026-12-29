// map.ts —— Leaflet 仿真地图基座：网格、障碍物与统一坐标系（CRS.Simple，单位：米）

import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MAP, OBSTACLES } from '@/config'
import type { Point } from '@/types'

/** 本地米制坐标 → Leaflet LatLng（x 向东，y 向北） */
export function toLatLng(p: Point): L.LatLngTuple {
  return [p.y, p.x]
}

/** 创建带网格与障碍物标注的仿真地图 */
export function createBaseMap(el: HTMLElement, options: { zoomControl?: boolean } = {}): L.Map {
  const map = L.map(el, {
    crs: L.CRS.Simple,
    minZoom: 2,
    maxZoom: 6,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    attributionControl: false,
    zoomControl: options.zoomControl !== false,
    doubleClickZoom: false,
  })

  const bounds = L.latLngBounds([0, 0], [MAP.height, MAP.width])
  map.fitBounds(bounds)
  map.setMaxBounds(bounds.pad(0.2))

  // 地图底色
  L.rectangle(bounds, { stroke: false, fillColor: '#141413', fillOpacity: 1, interactive: false }).addTo(map)

  // 网格线（每 20 米）
  const gridStyle = { color: '#2c2c2a', weight: 1, interactive: false }
  for (let x = 0; x <= MAP.width; x += 20) {
    L.polyline([[0, x], [MAP.height, x]], gridStyle).addTo(map)
  }
  for (let y = 0; y <= MAP.height; y += 20) {
    L.polyline([[y, 0], [y, MAP.width]], gridStyle).addTo(map)
  }

  // 坐标刻度标注
  for (let x = 20; x < MAP.width; x += 40) {
    L.marker([1.5, x], {
      icon: L.divIcon({ className: 'map-axis-label', html: `x=${x}`, iconSize: [0, 0] }),
      interactive: false,
    }).addTo(map)
  }
  for (let y = 20; y < MAP.height; y += 40) {
    L.marker([y, 1.5], {
      icon: L.divIcon({ className: 'map-axis-label', html: `y=${y}`, iconSize: [0, 0] }),
      interactive: false,
    }).addTo(map)
  }

  // 障碍物（圆 + 名称标注）
  for (const o of OBSTACLES) {
    L.circle(toLatLng(o), {
      radius: o.r,
      color: '#ec835a',
      weight: 1.5,
      fillColor: '#ec835a',
      fillOpacity: 0.16,
      interactive: false,
    }).addTo(map)
    L.marker(toLatLng(o), {
      icon: L.divIcon({ className: 'map-obstacle-label', html: `<span>${o.name}</span>`, iconSize: [0, 0] }),
      interactive: false,
    }).addTo(map)
  }

  return map
}

/** 创建车辆方向标记（箭头随航向角旋转；0° 为正东，逆时针为正） */
export function vehicleIcon(heading: number, color = '#3987e5'): L.DivIcon {
  return L.divIcon({
    className: 'map-vehicle-icon',
    html: `<div class="vehicle-arrow" style="transform: rotate(${90 - heading}deg); background:${color}"></div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })
}

/** 编号点标记（起点 / 途经点 / 终点） */
export function pointIcon(text: string, color: string): L.DivIcon {
  return L.divIcon({
    className: 'map-point-icon',
    html: `<div class="point-dot" style="background:${color}">${text}</div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  })
}
