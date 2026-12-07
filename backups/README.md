# Backups locais

Esta pasta é o destino por omissão dos scripts de backup. **Não commites dumps**:
os ficheiros podem conter dados pessoais de clientes.

```text
backups/
  db/       # pg_dump (formato custom)
  uploads/  # arquivos tar.gz da pasta uploads/
```

## Comandos

Com `DATABASE_URL` definido no ambiente (nunca commites o valor):

```bash
pnpm backup:db
pnpm backup:uploads
```

Os scripts:

- criam a pasta de destino com permissões restritas;
- validam que o dump é legível com `pg_restore --list`;
- removem ficheiros com mais de `KEEP_DAYS` dias (por omissão, 14).

## Restore

Com a aplicação parada:

```bash
pnpm exec bash scripts/restore-db.sh backups/db/aoda-AAAA-MM-DD_HHMMSS.dump
```

Depois restaura `uploads/`, confirma o schema com `pnpm db:migrate` e arranca a aplicação.

## Produção no Render

O Render Postgres pago já inclui backups geridos e point-in-time recovery. Além
disso, cria exports lógicos periódicos no Dashboard (Postgres → Backups) e guarda
uma cópia fora do Render. O disco de uploads também deve ser copiado para
armazenamento externo. Ver `README.md`, secção "Backup e recuperação".
