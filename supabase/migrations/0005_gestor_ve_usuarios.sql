-- O Gestor também cria pessoas, muda cargo e senha: precisa ver a lista de
-- usuários. Gravar continua só pela função "usuarios", que confere quem pede.
-- Rode depois do 0004. Nada é apagado.
drop policy leitura on usuario;
create policy leitura on usuario for select using (id = auth.uid() or eh_administrador() or tem_perfil('gestor'));
