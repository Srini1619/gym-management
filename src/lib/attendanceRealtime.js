export function subscribeToAttendanceChanges(supabase, channelName, onChange, onStatus) {
  let active = true
  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'attendance_records' },
      onChange,
    )
    .subscribe((status) => {
      if (active) {
        onStatus(status)
      }
    })
  const refreshOnFocus = () => onChange()

  window.addEventListener('focus', refreshOnFocus)
  return () => {
    active = false
    window.removeEventListener('focus', refreshOnFocus)
    void supabase.removeChannel(channel)
  }
}
