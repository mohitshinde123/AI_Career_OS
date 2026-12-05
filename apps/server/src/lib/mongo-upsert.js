/**
 * Executes an idempotent Mongoose `findOneAndUpdate(..., { upsert: true })`
 * with automatic single-retry recovery when two concurrent requests race to
 * insert the same unique-indexed document (MongoDB error code 11000).
 */
export function isDuplicateKeyError(error) {
  if (!error) return false;
  if (error.code === 11000) return true;
  if (error.cause && error.cause.code === 11000) return true;
  return typeof error.message === 'string' && error.message.includes('E11000');
}

export async function upsertWithDuplicateKeyRetry(
  model,
  filter,
  update,
  options = {},
) {
  const upsertOptions = {
    runValidators: true,
    setDefaultsOnInsert: true,
    returnDocument: 'after',
    ...options,
    upsert: true,
  };

  try {
    return await model.findOneAndUpdate(filter, update, upsertOptions);
  } catch (error) {
    if (!isDuplicateKeyError(error)) {
      throw error;
    }

    // The concurrent request inserted the document first. Retry as an update
    // without `$setOnInsert` / `upsert: true` so immutable fields are untouched.
    const retryUpdate = { ...update };
    if ('$setOnInsert' in retryUpdate) {
      delete retryUpdate.$setOnInsert;
    }

    return model.findOneAndUpdate(filter, retryUpdate, {
      ...upsertOptions,
      upsert: false,
      setDefaultsOnInsert: false,
    });
  }
}
