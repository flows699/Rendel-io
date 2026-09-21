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
import { BrandMark } from '@/components/shared/BrandMark'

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
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
      {/* Brand panel — desktop only; phones and tablets get straight to the form */}
      <div className="relative hidden overflow-hidden bg-primary text-primary-foreground lg:flex lg:flex-col lg:justify-between lg:p-12 dark:bg-[color-mix(in_oklab,var(--primary)_28%,var(--background))] dark:text-foreground">
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgb(255_255_255/0.18),transparent_45%),radial-gradient(circle_at_85%_90%,rgb(0_0_0/0.25),transparent_50%)]"
        />
        <div className="relative flex items-center gap-3">
          <BrandMark className="size-11 bg-primary-foreground/15 shadow-none ring-1 ring-primary-foreground/25 dark:text-foreground" />
          <span className="text-2xl font-bold tracking-tight">Rendel.io</span>
        </div>
        <div className="relative max-w-md space-y-3">
          <p className="text-4xl font-semibold leading-tight tracking-tight">
            Rendelés a pulttól az asztalig.
          </p>
          <p className="text-primary-foreground/75 dark:text-foreground/70">
            Asztalok, bár és készlet egy helyen — valós időben, az egész csapatnak.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm space-y-8">
          <div className="space-y-4 text-center lg:text-left">
            <BrandMark className="mx-auto size-12 lg:hidden" />
            <div className="space-y-1">
              <h1 className="text-2xl font-semibold tracking-tight">Üdv újra!</h1>
              <p className="text-sm text-muted-foreground">Lépj be a fiókodba a folytatáshoz.</p>
            </div>
          </div>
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
                size="lg"
                className="h-11 w-full"
                disabled={form.formState.isSubmitting}
              >
                {form.formState.isSubmitting ? 'Bejelentkezés…' : 'Bejelentkezés'}
              </Button>
            </form>
          </Form>
        </div>
      </div>
    </div>
  )
}
