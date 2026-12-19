/** Random id. crypto.randomUUID exists in secure browser contexts and Node 19+. */
export const newId = (prefix = ''): string => `${prefix}${crypto.randomUUID()}`;
