export function publicLink(key: string, parameter = 't') {
  const incoming = new URLSearchParams(location.hash.slice(1)).get(parameter)
  let token = incoming ?? ''
  try {
    if (incoming === null) token = sessionStorage.getItem(key) ?? ''
    else sessionStorage.setItem(key, token)
  } catch { /* 禁用存储时仍可使用本次链接 */ }
  history.replaceState({ ...history.state, current: location.pathname }, '', location.pathname)
  function forget() {
    try {
      if (sessionStorage.getItem(key) === token) sessionStorage.removeItem(key)
    } catch { /* 存储不可用 */ }
  }
  return { token, forget }
}
