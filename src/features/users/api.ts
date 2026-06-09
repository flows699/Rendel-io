import { httpsCallable } from 'firebase/functions'
import { functions } from '@/lib/firebase/init'
import type { Role } from '@shared/types/auth'

export type CreateUserParams = {
  email: string
  password: string
  displayName: string
  role: Role
}

export type UpdateUserParams = {
  uid: string
  displayName: string
  role: Role
  email?: string
  password?: string
}

export const createUserFn = httpsCallable<CreateUserParams, { uid: string }>(
  functions,
  'createUser',
)

export const deactivateUserFn = httpsCallable<{ uid: string }, { success: boolean }>(
  functions,
  'deactivateUser',
)

export const reactivateUserFn = httpsCallable<{ uid: string }, { success: boolean }>(
  functions,
  'reactivateUser',
)

export const updateUserFn = httpsCallable<UpdateUserParams, { success: boolean }>(
  functions,
  'updateUser',
)

export const deleteUserFn = httpsCallable<{ uid: string }, { success: boolean }>(
  functions,
  'deleteUser',
)
