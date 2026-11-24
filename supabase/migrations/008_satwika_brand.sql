-- Rebrand existing seeded catalog rows to Satwika Book Store.
-- Safe to run after 007_bookstore_catalog.sql and safe to run more than once.

update public.products
set author = 'Satwika Editorial Board',
    publisher = 'Satwika Publications'
where slug = 'current-affairs-yearbook-2027';

update public.products
set author = 'Satwika Exam Team',
    publisher = 'Satwika Publications'
where slug = 'mpsc-prelims-master-guide';
