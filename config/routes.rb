# frozen_string_literal: true

RedmineApp::Application.routes.draw do
  resources :projects, only: [] do
    resource :kanban, controller: 'kanban_boards', only: [:show] do
      get 'board_data', on: :member
      patch 'move_issue', on: :member
      post 'quick_create', on: :member
      get 'issue_detail', on: :member
      patch 'update_issue', on: :member
      post 'add_watcher', on: :member
      post 'remove_watcher', on: :member
      post 'add_relation', on: :member
      get 'settings', on: :member
      patch 'update_settings', on: :member
      post 'create_board', on: :member
      delete 'delete_board', on: :member
      get 'switch_board/:board_id', action: 'show', on: :member, as: 'switch_board'
    end
  end
end
