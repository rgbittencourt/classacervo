# Navegação licenciada para o ClassAtelier

O botão **Abrir ClassAtelier** não usa mais apenas o endereço público do editor. Primeiro mostra **“Validando seu acesso…”** e pede ao ClassClavis uma autorização específica para o destino.

A sessão válida do ClassAcervo identifica a pessoa, mas não concede automaticamente o ClassAtelier. O ClassClavis reconfirma a licença do ClassAcervo e verifica a licença do ClassAtelier. Somente então emite uma autorização de passagem de cinco minutos, exclusiva do destino.

Esse prazo curto protege apenas a passagem entre aplicativos. Ele não altera a licença nem a sessão permanente do proprietário. Se a licença do ClassAtelier não existir ou tiver sido encerrada, nenhuma URL autorizada nem token é fornecido, e o ClassAcervo informa a autorização necessária.

## Entrada, sessão e revalidação

- a concessão de abertura vale **5 minutos** e tem uso único;
- a sessão própria do proprietário é **permanente** e fica em `localStorage`;
- a sessão das demais pessoas vale até **8 horas** e fica em `sessionStorage`;
- leituras podem reutilizar a decisão por no máximo **60 segundos**;
- alterações nunca usam o cache: a licença é confirmada imediatamente antes de publicar, editar ou excluir;
- o endereço direto da gestão mostra somente a portaria. Cursos e aulas deliberadamente publicados permanecem acessíveis ao Moodle e aos estudantes.

![Portaria publicada do ClassAcervo](https://raw.githubusercontent.com/rgbittencourt/ecossistema-class-marcas/main/docs/imagens/acesso-licenciado/classacervo-portaria.png)
