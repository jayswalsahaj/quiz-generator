// Sends JSON to the API and returns the JSON it answers with.
// Throws an Error whose message can be shown to the user
export async function postJson(path, body, signal) {
  let response
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (err) {
    // fetch throws a TypeError when the network connection itself fails
    if (err instanceof TypeError) throw new Error('Could not reach the server.', { cause: err })
    throw err
  }

  // The API always answers in JSON. Anything else means the request never reached it
  const data = await response.json().catch(() => null)
  if (!data) throw new Error('Could not reach the API. Is it running on port 4000?')
  if (!response.ok) throw new Error(data.error ?? 'Something went wrong. Please try again.')
  return data
}
