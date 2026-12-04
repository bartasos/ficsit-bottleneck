import { expect, test } from 'vitest'
import { portsOf, type Component } from './ports'

test('places ports through their parents, with full rotation', () => {
  const comps = new Map<string, Component>([
    [
      'Mesh',
      {
        cls: 'StaticMeshComponent',
        props: {
          RelativeLocation: { X: 100, Y: 0, Z: 0 },
          RelativeRotation: { Pitch: 0, Yaw: 90, Roll: 0 },
        },
        parent: 'RootComponent',
      },
    ],
    [
      'Input0',
      {
        cls: 'FGFactoryConnectionComponent',
        props: {
          RelativeLocation: { X: 0, Y: -300, Z: 100 },
          RelativeRotation: { Pitch: 0, Yaw: -90, Roll: 0 },
        },
        parent: 'Mesh',
      },
    ],
    [
      'Output0',
      {
        cls: 'FGFactoryConnectionComponent',
        props: {
          mDirection: 'EFactoryConnectionDirection::FCD_OUTPUT',
          RelativeLocation: { X: 0, Y: 300, Z: 0 },
        },
        parent: null,
      },
    ],
    [
      'Top',
      {
        cls: 'FGPipeConnectionFactory',
        props: {
          mPipeConnectionType: 'EPipeConnectionType::PCT_PRODUCER',
          RelativeLocation: { X: 0, Y: 0, Z: 200 },
          RelativeRotation: { Pitch: 90, Yaw: 0, Roll: 0 },
        },
        parent: 'RootComponent',
      },
    ],
    ['Side', { cls: 'BP_PipeConnection_C', props: {}, parent: 'Missing' }],
  ])
  expect(portsOf(comps)).toEqual([
    {
      kind: 'belt',
      direction: 'in',
      name: 'Input0',
      position: { x: 400, y: 0, z: 100 },
      facing: { x: 1, y: 0, z: 0 },
    },
    {
      kind: 'belt',
      direction: 'out',
      name: 'Output0',
      position: { x: 0, y: 300, z: 0 },
      facing: { x: 1, y: 0, z: 0 },
    },
    {
      kind: 'pipe',
      direction: 'out',
      name: 'Top',
      position: { x: 0, y: 0, z: 200 },
      facing: { x: 0, y: 0, z: 1 },
    },
    {
      kind: 'pipe',
      direction: 'any',
      name: 'Side',
      position: { x: 0, y: 0, z: 0 },
      facing: { x: 1, y: 0, z: 0 },
    },
  ])
})
