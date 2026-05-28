import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { signInWithEmailAndPassword } from 'firebase/auth'
import { type FirebaseError } from 'firebase/app'
import { auth } from '@/lib/firebase/init'
import { useAuth } from '../AuthContext'
import { RoleRedirect } from './RoleRedirect'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

const loginSchema = z.object({
  email: z.string().email('Érvénytelen e-mail cím'),
  password: z.string().min(1, 'Add meg a jelszót'),
})
type LoginValues = z.infer<typeof loginSchema>

function mapFirebaseError(error: FirebaseError): string {
  switch (error.code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Hibás e-mail cím vagy jelszó'
    case 'auth/invalid-email':
      return 'Érvénytelen e-mail cím'
    case 'auth/user-disabled':
      return 'Ez a fiók le van tiltva'
    case 'auth/too-many-requests':
      return 'Túl sok sikertelen próbálkozás. Próbálkozz később'
    default:
      return 'Bejelentkezési hiba. Próbálkozz újra'
  }
}

export function LoginPage() {
  const { user, role, loading } = useAuth()
  const [authError, setAuthError] = useState<string | null>(null)

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  if (!loading && user && role) {
    return <RoleRedirect />
  }

  async function onSubmit(values: LoginValues) {
    setAuthError(null)
    try {
      await signInWithEmailAndPassword(auth, values.email, values.password)
    } catch (err) {
      setAuthError(mapFirebaseError(err as FirebaseError))
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl text-primary">Rendel.io</CardTitle>
          <CardDescription>Lépj be a fiókodba</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>E-mail cím</FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        placeholder="pelda@rendel.io"
                        autoComplete="email"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Jelszó</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        autoComplete="current-password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {authError && (
                <p className="text-sm text-destructive">{authError}</p>
              )}
              <Button
                type="submit"
                className="w-full"
                disabled={form.formState.isSubmitting}
              >
                {form.formState.isSubmitting ? 'Bejelentkezés…' : 'Bejelentkezés'}
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  )
}
