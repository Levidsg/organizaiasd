"use client"

import React from "react"

import { useState } from "react"
import useSWR, { mutate as globalMutate } from "swr"
import { notifyChange } from "@/lib/realtime"
import { Plus, Pencil, Trash2, Search } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "sonner"

const fetcher = (url: string) => fetch(url).then((r) => r.json())

const PRESET_COLORS = [
  "#2563EB", "#059669", "#D97706", "#DC2626",
  "#7C3AED", "#0891B2", "#BE185D", "#4F46E5",
]

interface Department {
  id: string
  name: string
  description: string | null
  color: string
  director: string | null
}

export function DepartmentsView() {
  const { data: departments, mutate } = useSWR<Department[]>("/api/departments", fetcher)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Department | null>(null)
  const [form, setForm] = useState({ name: "", description: "", color: "#2563EB", director: "" })
  const [search, setSearch] = useState("")

  function openCreate() {
    setEditing(null)
    setForm({ name: "", description: "", color: "#2563EB", director: "" })
    setDialogOpen(true)
  }

  function openEdit(dept: Department) {
    setEditing(dept)
    setForm({ name: dept.name, description: dept.description || "", color: dept.color, director: dept.director || "" })
    setDialogOpen(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const method = editing ? "PUT" : "POST"
    const body = editing ? { ...form, id: editing.id } : form

    const res = await fetch("/api/departments", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })

    if (res.ok) {
      toast.success(editing ? "Departamento atualizado" : "Departamento criado")
      mutate()
      globalMutate((key) => typeof key === "string" && key.startsWith("/api/events"))
      notifyChange("departments")
      setDialogOpen(false)
    } else {
      const errData = await res.json().catch(() => ({}))
      console.error("Department save error:", errData)
      toast.error(`Erro ao salvar: ${errData.error || res.statusText}`)
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Remover este departamento?")) return
    const res = await fetch(`/api/departments?id=${id}`, { method: "DELETE" })
    if (res.ok) {
      toast.success("Departamento removido")
      mutate()
      globalMutate((key) => typeof key === "string" && key.startsWith("/api/events"))
      notifyChange("departments")
    } else {
      toast.error("Erro ao remover departamento.")
    }
  }

  const filteredDepartments = departments?.filter(d => 
    d.name.toLowerCase().includes(search.toLowerCase()) || 
    (d.director && d.director.toLowerCase().includes(search.toLowerCase())) ||
    (d.description && d.description.toLowerCase().includes(search.toLowerCase()))
  ) || []

  return (
    <div className="p-4 md:p-6 w-full">
      <div className="flex flex-col gap-4 md:gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-serif text-2xl md:text-[28px] md:leading-9 font-semibold text-foreground">
            Departamentos
          </h1>
          <p className="hidden sm:block text-sm text-muted-foreground">
            Os ministérios da igreja e quem dirige cada um
          </p>
        </div>

        <div className="flex gap-2 items-center justify-between sm:mt-2">
          <div className="flex flex-1 sm:max-w-md items-center relative min-w-0">
            <Search className="h-4 w-4 absolute left-3 text-muted-foreground" />
            <Input 
              placeholder="Pesquisar" 
              value={search} 
              onChange={e => setSearch(e.target.value)} 
              className="pl-9 h-9" 
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button onClick={openCreate} size="sm" className="h-9 gap-1">
                  <Plus className="h-4 w-4" />
                  <span className="sm:hidden">Novo</span>
                  <span className="hidden sm:inline">Novo departamento</span>
                </Button>
              </DialogTrigger>
              <DialogContent>
              <DialogHeader>
                <DialogTitle>{editing ? "Editar Departamento" : "Novo Departamento"}</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="flex flex-col gap-3">
                <div className="flex flex-col gap-2">
                  <Label>Nome</Label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Nome do departamento"
                    required
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label>Diretor / Titular</Label>
                  <Input
                    value={form.director}
                    onChange={(e) => setForm({ ...form, director: e.target.value })}
                    placeholder="Nome do diretor (opcional)"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label>Descrição</Label>
                  <Textarea
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Descrição (opcional)"
                    rows={2}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label>Cor</Label>
                  <div className="flex items-center gap-2 flex-wrap">
                    {PRESET_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setForm({ ...form, color })}
                        className="w-8 h-8 rounded-lg border-2 transition-[border-color,transform]"
                        style={{
                          backgroundColor: color,
                          borderColor: form.color === color ? "hsl(var(--foreground))" : "transparent",
                          transform: form.color === color ? "scale(1.15)" : "scale(1)",
                        }}
                        aria-label={`Selecionar cor ${color}`}
                      />
                    ))}
                    <Input
                      type="color"
                      value={form.color}
                      onChange={(e) => setForm({ ...form, color: e.target.value })}
                      className="w-8 h-8 p-0 border-0 cursor-pointer"
                    />
                  </div>
                </div>
                <Button type="submit">{editing ? "Atualizar" : "Criar"}</Button>
              </form>
            </DialogContent>
          </Dialog>
          </div>
        </div>

        {!departments || departments.length === 0 ? (
          <Card className="mt-4">
            <CardContent className="py-12 text-center text-muted-foreground">
              <p>Nenhum departamento cadastrado.</p>
              <p className="text-xs mt-1">Clique em &quot;Novo departamento&quot; para começar.</p>
            </CardContent>
          </Card>
        ) : filteredDepartments.length === 0 ? (
          <Card className="mt-4">
            <CardContent className="py-12 text-center text-muted-foreground">
              <Search className="h-10 w-10 mx-auto mb-3 opacity-40" />
              <p>Nenhum departamento encontrado.</p>
              <p className="text-xs mt-1">Tente buscar por outro termo.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:mt-4">
            {filteredDepartments.map((dept) => (
              <Card key={dept.id} className="group">
                <CardHeader className="p-4 pb-1 sm:p-5 sm:pb-1">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: dept.color }}
                      />
                      <CardTitle className="text-base tracking-normal text-card-foreground">{dept.name}</CardTitle>
                    </div>
                    <div className="flex items-center gap-0.5 -mr-2 -mt-1 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 md:h-7 md:w-7 text-muted-foreground"
                        onClick={() => openEdit(dept)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span className="sr-only">Editar</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 md:h-7 md:w-7 text-muted-foreground hover:text-destructive"
                        onClick={() => handleDelete(dept.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span className="sr-only">Remover</span>
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-1 p-4 pt-0 pl-10 sm:p-5 sm:pt-0 sm:pl-11">
                  {dept.director && (
                    <p className="text-sm text-foreground">
                      {dept.director}
                    </p>
                  )}
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    {dept.description || "Sem descrição"}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
