import assert from 'node:assert/strict'
import test from 'node:test'
import { subscribeToAttendanceChanges } from './attendanceRealtime.js'

test('subscribes to attendance changes and refreshes on window focus', () => {
  const previousWindow = globalThis.window
  const listeners = new Map()
  let changeHandler
  let statusHandler
  let removedChannel
  const channel = {
    on(event, filter, handler) {
      assert.equal(event, 'postgres_changes')
      assert.deepEqual(filter, {
        event: '*',
        schema: 'public',
        table: 'attendance_records',
      })
      changeHandler = handler
      return this
    },
    subscribe(handler) {
      statusHandler = handler
      return this
    },
  }
  const supabase = {
    channel(name) {
      assert.equal(name, 'attendance-test')
      return channel
    },
    removeChannel(value) {
      removedChannel = value
      return Promise.resolve()
    },
  }
  let changeCount = 0
  const statuses = []

  globalThis.window = {
    addEventListener(event, handler) {
      listeners.set(event, handler)
    },
    removeEventListener(event, handler) {
      assert.equal(listeners.get(event), handler)
      listeners.delete(event)
    },
  }

  try {
    const unsubscribe = subscribeToAttendanceChanges(
      supabase,
      'attendance-test',
      () => { changeCount += 1 },
      (status) => statuses.push(status),
    )

    changeHandler()
    listeners.get('focus')()
    statusHandler('SUBSCRIBED')
    assert.equal(changeCount, 2)
    assert.deepEqual(statuses, ['SUBSCRIBED'])

    unsubscribe()
    assert.equal(removedChannel, channel)
    assert.equal(listeners.has('focus'), false)
    statusHandler('CHANNEL_ERROR')
    assert.deepEqual(statuses, ['SUBSCRIBED'])
  } finally {
    if (previousWindow === undefined) {
      delete globalThis.window
    } else {
      globalThis.window = previousWindow
    }
  }
})
