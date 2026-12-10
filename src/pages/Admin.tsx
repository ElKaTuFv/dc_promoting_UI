import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '../api'
import { useAuth } from '../Auth'
import type { AdminUser, PlanRecord } from '../types'
import { Banner, Btn, Field, PageHead, Tbl, fmt, inp, toast } from '../ui'

const blankPlan = { name: '', description: '', price: '0', duration_days: '30', is_active: true }
const daysFromNow = (value: string) => value.trim() === '' ? undefined : Number(value)

export default function Admin() {
  const qc = useQueryClient()
  const auth = useAuth()
  const features = useQuery({ queryKey: ['admin', 'features'], queryFn: adminApi.features })
  const plans = useQuery({ queryKey: ['admin', 'plans'], queryFn: adminApi.plans })
  const users = useQuery({ queryKey: ['admin', 'users'], queryFn: adminApi.users })
  const [featureForm, setFeatureForm] = useState({ feature_key: '', name: '', value_type: 'boolean' as 'boolean' | 'integer', description: '' })
  const [planForm, setPlanForm] = useState(blankPlan)
  const [editingPlan, setEditingPlan] = useState<PlanRecord | null>(null)
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null)
  const [matrix, setMatrix] = useState<Record<string, string>>({})
  const [matrixError, setMatrixError] = useState('')
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null)
  const [subscriptionForm, setSubscriptionForm] = useState({ plan_id: '', extend_days: '' })
  const featureList = features.data ?? []
  const planList = plans.data ?? []
  const selectedPlan = planList.find((plan) => plan.id === selectedPlanId)

  useEffect(() => {
    if (!selectedPlan) return
    setMatrix(Object.fromEntries(featureList.map((feature) => [
      feature.feature_key,
      selectedPlan.features[feature.feature_key] ?? (feature.value_type === 'boolean' ? 'false' : '0'),
    ])))
  }, [selectedPlanId, plans.data, features.data])

  const refreshAdminData = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['admin', 'features'] }),
    qc.invalidateQueries({ queryKey: ['admin', 'plans'] }),
    qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  ])
  const createFeature = useMutation({
    mutationFn: () => adminApi.createFeature({ ...featureForm, description: featureForm.description.trim() || null }),
    onSuccess: async () => {
      toast('success', 'Fitur berhasil dibuat.')
      setFeatureForm({ feature_key: '', name: '', value_type: 'boolean', description: '' })
      await refreshAdminData()
    },
  })
  const savePlan = useMutation({
    mutationFn: () => {
      const body = {
        name: planForm.name.trim(),
        description: planForm.description.trim() || null,
        price: Number(planForm.price),
        duration_days: Number(planForm.duration_days),
        is_active: planForm.is_active,
      }
      return editingPlan ? adminApi.updatePlan(editingPlan.id, body) : adminApi.createPlan(body)
    },
    onSuccess: async () => {
      toast('success', editingPlan ? 'Plan berhasil diperbarui.' : 'Plan berhasil dibuat.')
      setEditingPlan(null)
      setPlanForm(blankPlan)
      await refreshAdminData()
      await auth.refreshMe()
    },
  })
  const deletePlan = useMutation({
    mutationFn: (id: number) => adminApi.deletePlan(id),
    onSuccess: async (result) => {
      toast('success', result.status === 'deactivated' ? 'Plan digunakan subscription; plan dinonaktifkan.' : 'Plan berhasil dihapus.')
      await refreshAdminData()
      await auth.refreshMe()
    },
  })
  const saveMatrix = useMutation({
    mutationFn: () => {
      if (!selectedPlanId) throw new Error('Pilih plan sebelum menyimpan feature matrix.')
      const values = featureList.map((feature) => ({ feature_key: feature.feature_key, value: matrix[feature.feature_key] ?? (feature.value_type === 'boolean' ? 'false' : '0') }))
      return adminApi.setPlanFeatures(selectedPlanId, values)
    },
    onSuccess: async () => {
      toast('success', 'Feature matrix berhasil diperbarui.')
      await refreshAdminData()
      await auth.refreshMe()
    },
  })
  const assignSubscription = useMutation({
    mutationFn: () => {
      if (!selectedUser) throw new Error('Pilih user sebelum menetapkan subscription.')
      const days = daysFromNow(subscriptionForm.extend_days)
      return adminApi.assignSubscription(selectedUser.id, {
        plan_id: Number(subscriptionForm.plan_id),
        ...(days !== undefined ? { extend_days: days } : {}),
      })
    },
    onSuccess: async () => {
      toast('success', 'Subscription user berhasil diperbarui.')
      setSelectedUser(null)
      await qc.invalidateQueries({ queryKey: ['admin', 'users'] })
      if (selectedUser?.id === auth.profile?.user.id) await auth.refreshMe()
    },
  })

  const featureSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!/^[a-z][a-z0-9_]*$/.test(featureForm.feature_key.trim())) {
      toast('error', 'Key harus diawali huruf kecil dan hanya berisi huruf kecil, angka, atau garis bawah.')
      return
    }
    createFeature.mutate()
  }
  const planSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!Number.isFinite(Number(planForm.price)) || Number(planForm.price) < 0 ||
        !/^[1-9]\d*$/.test(planForm.duration_days) ||
        !/^\d+(\.\d{1,2})?$/.test(planForm.price)) {
      toast('error', 'Harga harus angka non-negatif dengan maksimal 2 desimal; durasi harus bilangan bulat positif.')
      return
    }
    savePlan.mutate()
  }
  const startEditingPlan = (plan: PlanRecord) => {
    setEditingPlan(plan)
    setPlanForm({ name: plan.name, description: plan.description ?? '', price: String(plan.price), duration_days: String(plan.duration_days), is_active: plan.is_active })
  }
  const startSubscription = (user: AdminUser) => {
    setSelectedUser(user)
    setSubscriptionForm({
      plan_id: String(planList.find((plan) => plan.is_active)?.id ?? ''),
      extend_days: '',
    })
  }

  return (
    <>
      <PageHead title="Administrasi" sub="Kelola feature registry, plan, entitlement, user, dan subscription. Semua perubahan tetap divalidasi oleh backend." />

      <section className="mb-8 rounded-lg bg-surface p-5 ring-1 ring-line">
        <h2 className="mb-4 text-lg font-semibold">Feature registry</h2>
        <form className="mb-5 grid gap-3 md:grid-cols-2" onSubmit={featureSubmit}>
          <Field label="Feature key"><input className={inp} pattern="[a-z][a-z0-9_]*" maxLength={120} required value={featureForm.feature_key} onChange={(e) => setFeatureForm({ ...featureForm, feature_key: e.target.value })} /></Field>
          <Field label="Nama"><input className={inp} maxLength={160} required value={featureForm.name} onChange={(e) => setFeatureForm({ ...featureForm, name: e.target.value })} /></Field>
          <Field label="Tipe nilai"><select className={inp} value={featureForm.value_type} onChange={(e) => setFeatureForm({ ...featureForm, value_type: e.target.value as 'boolean' | 'integer' })}><option value="boolean">Boolean</option><option value="integer">Integer</option></select></Field>
          <Field label="Deskripsi"><input className={inp} value={featureForm.description} onChange={(e) => setFeatureForm({ ...featureForm, description: e.target.value })} /></Field>
          <Btn type="submit" className="md:col-span-2" disabled={createFeature.isPending}>{createFeature.isPending ? 'Menyimpan…' : 'Buat fitur'}</Btn>
          {createFeature.isError && <p role="alert" className="text-sm text-red-300 md:col-span-2">{createFeature.error.message}</p>}
        </form>
        {features.isLoading ? <p aria-busy className="text-sm text-muted">Memuat fitur…</p> : features.isError ? <Banner kind="error">{features.error.message}</Banner> : !featureList.length ? <p className="text-sm text-muted">Belum ada fitur.</p> : (
          <Tbl head={['Key', 'Nama', 'Tipe nilai', 'Deskripsi']}>
            {featureList.map((feature) => <tr key={feature.id}><td className="font-mono">{feature.feature_key}</td><td>{feature.name}</td><td>{feature.value_type}</td><td>{feature.description || '—'}</td></tr>)}
          </Tbl>
        )}
      </section>

      <section className="mb-8 rounded-lg bg-surface p-5 ring-1 ring-line">
        <h2 className="mb-4 text-lg font-semibold">Subscription plans</h2>
        <form className="mb-5 grid gap-3 md:grid-cols-2" onSubmit={planSubmit}>
          <Field label="Nama plan"><input className={inp} maxLength={120} required value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} /></Field>
          <Field label="Deskripsi"><input className={inp} value={planForm.description} onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })} /></Field>
          <Field label="Harga"><input className={inp} inputMode="decimal" required value={planForm.price} onChange={(e) => setPlanForm({ ...planForm, price: e.target.value })} /></Field>
          <Field label="Durasi (hari)"><input className={inp} inputMode="numeric" required value={planForm.duration_days} onChange={(e) => setPlanForm({ ...planForm, duration_days: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={planForm.is_active} onChange={(e) => setPlanForm({ ...planForm, is_active: e.target.checked })} />Plan aktif</label>
          <div className="flex gap-2">
            <Btn type="submit" disabled={savePlan.isPending}>{savePlan.isPending ? 'Menyimpan…' : editingPlan ? 'Simpan perubahan' : 'Buat plan'}</Btn>
            {editingPlan && <Btn variant="ghost" onClick={() => { setEditingPlan(null); setPlanForm(blankPlan) }}>Batal edit</Btn>}
          </div>
          {savePlan.isError && <p role="alert" className="text-sm text-red-300 md:col-span-2">{savePlan.error.message}</p>}
        </form>
        {plans.isLoading ? <p aria-busy className="text-sm text-muted">Memuat plan…</p> : plans.isError ? <Banner kind="error">{plans.error.message}</Banner> : !planList.length ? <p className="text-sm text-muted">Belum ada plan.</p> : (
          <Tbl head={['Nama', 'Harga', 'Durasi', 'Status', 'Features', 'Aksi']}>
            {planList.map((plan) => <tr key={plan.id}>
              <td className="font-medium">{plan.name}</td><td>{plan.price}</td><td>{plan.duration_days} hari</td><td>{plan.is_active ? 'Aktif' : 'Nonaktif'}</td>
              <td>{Object.keys(plan.features).length}</td>
              <td className="whitespace-nowrap">
                <Btn variant="ghost" onClick={() => { setSelectedPlanId(plan.id); document.getElementById('plan-features')?.scrollIntoView({ behavior: 'smooth' }) }}>Atur fitur</Btn>{' '}
                <Btn variant="ghost" onClick={() => startEditingPlan(plan)}>Ubah</Btn>{' '}
                {plan.is_active
                  ? <Btn variant="danger" disabled={deletePlan.isPending} onClick={() => { if (window.confirm(`Hapus atau nonaktifkan plan “${plan.name}”?`)) deletePlan.mutate(plan.id) }}>Hapus/nonaktifkan</Btn>
                  : <Btn variant="ghost" onClick={() => startEditingPlan({ ...plan, is_active: true })}>Aktifkan</Btn>}
              </td>
            </tr>)}
          </Tbl>
        )}
        {deletePlan.isError && <p role="alert" className="mt-3 text-sm text-red-300">{deletePlan.error.message}</p>}
      </section>

      <section id="plan-features" className="mb-8 scroll-mt-6 rounded-lg bg-surface p-5 ring-1 ring-line">
        <h2 className="mb-4 text-lg font-semibold">Feature matrix per plan</h2>
        <Field label="Plan"><select className={inp} value={selectedPlanId ?? ''} onChange={(e) => setSelectedPlanId(e.target.value ? Number(e.target.value) : null)}><option value="">Pilih plan…</option>{planList.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></Field>
        {selectedPlan && <form className="mt-4 space-y-3" onSubmit={(event) => {
          event.preventDefault()
          const invalid = featureList.find((feature) => feature.value_type === 'integer' && !/^\d+$/.test(matrix[feature.feature_key] ?? '0'))
          if (invalid) {
            setMatrixError(`${invalid.feature_key} harus berupa bilangan bulat non-negatif.`)
            return
          }
          setMatrixError('')
          saveMatrix.mutate()
        }}>
          {!featureList.length && <p className="text-sm text-muted">Buat fitur terlebih dahulu sebelum menyusun matrix.</p>}
          {featureList.map((feature) => <div key={feature.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2">
            <div><p className="font-medium">{feature.name} <span className="font-mono text-xs text-muted">({feature.feature_key})</span></p><p className="text-xs text-muted">{feature.value_type}</p></div>
            {feature.value_type === 'boolean'
              ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label={`${feature.feature_key} aktif`} checked={matrix[feature.feature_key] === 'true'} onChange={(e) => { setMatrix({ ...matrix, [feature.feature_key]: e.target.checked ? 'true' : 'false' }); setMatrixError('') }} />Aktif</label>
              : <input className={`${inp} max-w-40`} type="number" min="0" step="1" inputMode="numeric" aria-label={feature.feature_key} value={matrix[feature.feature_key] ?? '0'} onChange={(e) => { setMatrix({ ...matrix, [feature.feature_key]: e.target.value }); setMatrixError('') }} />}
          </div>)}
          {matrixError && <p role="alert" className="text-sm text-red-300">{matrixError}</p>}
          {saveMatrix.isError && <p role="alert" className="text-sm text-red-300">{saveMatrix.error.message}</p>}
          <Btn type="submit" disabled={saveMatrix.isPending || !featureList.length}>{saveMatrix.isPending ? 'Menyimpan…' : 'Simpan feature matrix'}</Btn>
        </form>}
      </section>

      <section className="rounded-lg bg-surface p-5 ring-1 ring-line">
        <h2 className="mb-4 text-lg font-semibold">User dan subscription</h2>
        {users.isLoading ? <p aria-busy className="text-sm text-muted">Memuat user…</p> : users.isError ? <Banner kind="error">{users.error.message}</Banner> : !users.data?.length ? <p className="text-sm text-muted">Belum ada user.</p> : (
          <Tbl head={['User', 'Role', 'Status subscription', 'Plan', 'Berlaku sampai', 'Aksi']}>
            {users.data.map((user) => <tr key={user.id}>
              <td><span className="font-medium">{user.username}</span><span className="block text-xs text-muted">{user.email}</span></td>
              <td>{user.role}</td><td>{user.subscription?.status ?? 'none'}</td><td>{user.subscription?.plan_name ?? '—'}</td>
              <td>{user.subscription?.expires_at ? fmt(user.subscription.expires_at) : '—'}</td>
              <td><Btn variant="ghost" onClick={() => startSubscription(user)}>Tetapkan/perpanjang</Btn></td>
            </tr>)}
          </Tbl>
        )}
        {selectedUser && <form className="mt-5 grid gap-3 rounded-md border border-line p-4 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); assignSubscription.mutate() }}>
          <h3 className="font-semibold md:col-span-2">Subscription untuk {selectedUser.username}</h3>
          <Field label="Plan"><select className={inp} required value={subscriptionForm.plan_id} onChange={(e) => setSubscriptionForm({ ...subscriptionForm, plan_id: e.target.value })}><option value="">Pilih plan…</option>{planList.filter((plan) => plan.is_active).map((plan) => <option key={plan.id} value={plan.id}>{plan.name} · {plan.duration_days} hari</option>)}</select></Field>
          <Field label="Masa berlaku (hari)" hint="Kosongkan untuk memakai durasi plan. Jika plan sama dengan subscription aktif, nilai ini menjadi tambahan hari.">
            <input className={inp} type="number" min="1" step="1" value={subscriptionForm.extend_days} onChange={(e) => setSubscriptionForm({ ...subscriptionForm, extend_days: e.target.value })} />
          </Field>
          {assignSubscription.isError && <p role="alert" className="text-sm text-red-300 md:col-span-2">{assignSubscription.error.message}</p>}
          <div className="flex gap-2 md:col-span-2">
            <Btn type="submit" disabled={assignSubscription.isPending || !planList.some((plan) => plan.id === Number(subscriptionForm.plan_id) && plan.is_active)}>{assignSubscription.isPending ? 'Menyimpan…' : 'Tetapkan/perpanjang'}</Btn>
            <Btn variant="ghost" onClick={() => setSelectedUser(null)}>Batal</Btn>
          </div>
        </form>}
      </section>
    </>
  )
}
