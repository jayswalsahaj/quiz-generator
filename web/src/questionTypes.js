// The question types the API knows, in the order the pages show them
export const QUESTION_TYPES = [
  { value: 'mcq', label: 'Multiple choice' },
  { value: 'truefalse', label: 'True/False' },
  { value: 'multi', label: 'Multi-select' },
]

// Adds the option to the list, or removes it if it is already there. The result stays in order
export const toggleIndex = (indexes, index) =>
  indexes.includes(index)
    ? indexes.filter((i) => i !== index)
    : [...indexes, index].sort((a, b) => a - b)
