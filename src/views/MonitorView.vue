<!-- MonitorView.vue —— 实时监控页：状态面板、地图轨迹、激光雷达、传感器图表与摄像头画面 -->
<script setup lang="ts">
import StatusPanel from '@/components/StatusPanel.vue'
import VehicleMap from '@/components/VehicleMap.vue'
import LidarCanvas from '@/components/LidarCanvas.vue'
import SensorCharts from '@/components/SensorCharts.vue'
import CameraPanel from '@/components/CameraPanel.vue'

const hlsUrl = import.meta.env.VITE_HLS_URL || ''
</script>

<template>
  <div class="page">
    <StatusPanel />

    <div class="grid-12">
      <section class="panel col-7">
        <div class="panel-head">
          <h3 class="panel-title">实时地图与轨迹</h3>
          <div class="panel-extra"><span>仿真地图 · 200m × 120m</span></div>
        </div>
        <div class="panel-body">
          <VehicleMap />
        </div>
      </section>

      <section class="panel col-5">
        <div class="panel-head">
          <h3 class="panel-title">激光雷达点云</h3>
          <div class="panel-extra"><span>Canvas 渲染 · 5Hz</span></div>
        </div>
        <div class="panel-body">
          <LidarCanvas />
        </div>
      </section>
    </div>

    <section class="panel">
      <div class="panel-head">
        <h3 class="panel-title">传感器数据</h3>
        <div class="panel-extra"><span>IMU · 毫米波 / 超声波测距 · 环境仪表</span></div>
      </div>
      <div class="panel-body">
        <SensorCharts />
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h3 class="panel-title">摄像头画面</h3>
        <div class="panel-extra">
          <span>{{ hlsUrl ? 'HLS 实时流（hls.js）' : '模拟视频流（仿真平台）' }}</span>
        </div>
      </div>
      <div class="panel-body">
        <CameraPanel />
      </div>
    </section>
  </div>
</template>
