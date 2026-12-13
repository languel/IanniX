export function format(t) {
  const n = Math.floor(t * 1000)
  return (
    [Math.floor(n / 3600000), Math.floor(n / 60000) % 60, Math.floor(n / 1000) % 60]
      .map((v) => String(v).padStart(2, '0'))
      .join(':') +
    '.' +
    String(n % 1000).padStart(3, '0')
  )
}
