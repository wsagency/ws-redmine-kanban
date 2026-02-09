# frozen_string_literal: true

# Load the Redmine test helper
require File.expand_path('../../../test/test_helper', __dir__)

# Ensure plugin fixtures are available
ActiveSupport::TestCase.fixture_path = File.expand_path('fixtures', __dir__)
