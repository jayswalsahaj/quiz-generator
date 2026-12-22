// Both functions return the JSON the API answers with, or throw an Error
// whose message can be shown to the user

export function getJson(path, signal) {
  return requestJson(path, { signal })
}

export function postJson(path, body, signal) {
  return requestJson(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
}

async function requestJson(path, options) {
  let response
  try {
    response = await fetch(path, options)
  } catch (err) {
    // fetch throws a TypeError when the network connection itself fails
    if (err instanceof TypeError) throw new Error('Could not reach the server.', { cause: err })
    throw err
  }

  // The API always answers in JSON. Anything else means the request never reached it
  const data = await response.json().catch(() => null)
  if (!data) throw new Error('Could not reach the API. Is it running on port 4000?')
  if (!response.ok) {
    const error = new Error(data.error ?? 'Something went wrong. Please try again.')
    error.status = response.status // lets a page treat "404 not found" differently
    throw error
  }
  return data
}
